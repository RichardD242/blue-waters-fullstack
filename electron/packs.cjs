// Trip Packs: a local collection of library resources for one journey, plus a checklist and notes.
//   <userData>/packs.json   { version, packs: [...] }   (atomic writes)
// Packs only reference library items by id; removing an item from a pack never deletes the file.
// A pack can be shared as one ".fjordpack" file: gzip-compressed json with a versioned manifest
// and the bundled resources. Imports are validated (size limits, types, no paths are ever trusted).

const { app } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const zlib = require("node:zlib");
const { pipeline } = require("node:stream/promises");
const { promisify } = require("node:util");
const os = require("node:os");
const crypto = require("node:crypto");
const { randomUUID } = crypto;
const library = require("./library.cjs");
const coverage = require("./coverage.cjs");
const maps = require("./maps.cjs");
const samplePage = require("./sample-page.cjs");
const { writeFileAtomic } = require("./atomic-file.cjs");

const VERSION = 1;
const PACK_FORMAT = "fjord-ranger-trip-pack";
const MAX_PACK_FILE = 300 * 1024 * 1024; // compressed
const MAX_PACK_CONTENT = 600 * 1024 * 1024; // uncompressed
const MAX_RESOURCES = 200;
// raw file bytes a pack may carry: base64 (+33%) must stay under MAX_PACK_CONTENT
const MAX_EXPORT_BYTES = 400 * 1024 * 1024;

const file = () => path.join(app.getPath("userData"), "packs.json");
let packs = null;
let onChange = () => {};

function load() {
  if (packs) return packs;
  try {
    const data = JSON.parse(fs.readFileSync(file(), "utf8"));
    packs = Array.isArray(data.packs) ? data.packs : [];
  } catch {
    packs = [];
  }
  return packs;
}

function save() {
  writeFileAtomic(file(), JSON.stringify({ version: VERSION, packs }, null, 2), { durable: true });
  onChange();
}

const now = () => new Date().toISOString();
const find = (id) => load().find((p) => p.id === id) ?? null;

const contains = (a, b) => a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3];
const validBounds = (b) => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite);

const KINDS = ["page", "pdf", "document", "note", "route", "map", "image"];

/** why a resource that is on this computer still can't be used offline, or null */
function resourceProblem(item) {
  if (!KINDS.includes(item.kind)) return "this kind of file isn't supported";
  if (item.kind !== "note" && !(item.size > 0)) return "the file is empty";
  const broken = library.problem(item.id); // the file itself: whole, cut off, damaged
  if (broken) return broken;
  if (item.meta?.error) return item.meta.error;
  if (item.kind === "route" && (!(item.meta?.points > 0) || !validBounds(item.meta?.bounds))) return "this file has no usable track or route";
  if (item.kind === "map" && !validBounds(item.meta?.bounds)) return "this map has no area information, so it can't be shown";
  if (item.kind === "pdf" && item.meta?.text === "unreadable") return "this pdf couldn't be read, it may be damaged";
  return null;
}

/**
 * how well the maps in this pack cover each route, from the tiles that really exist along it
 * (coverage.cjs). state: ready | partial | route-only | map-needed | invalid | checking
 */
function routeCoverage(items) {
  const mapsHere = items.filter((i) => i.kind === "map");
  const usableMaps = mapsHere.filter((m) => coverage.usable(m).ok);
  return items
    .filter((i) => i.kind === "route")
    .map((route) => {
      const base = { id: route.id, title: route.title, covered: 0, mapIds: [] };
      const problem = route.available ? resourceProblem(route) : "the route file is missing";
      if (problem) return { ...base, state: "invalid", reason: problem };
      // a region fjord ranger offers that would cover the whole route (by its area; checked once added)
      const region = maps.catalog().find((r) => contains(r.bounds, route.meta.bounds));
      const offer = region ? { regionId: region.id, regionName: region.name } : {};
      if (usableMaps.length === 0) return { ...base, ...offer, state: region ? "map-needed" : "route-only" };
      const result = coverage.peek(route, usableMaps);
      if (!result) return { ...base, state: "checking" };
      // the map view shows one map at a time: only a single map that has the whole route makes it ready
      const covered = result.error ? 0 : result.covered;
      const state = covered >= 1 ? "ready" : covered > 0 ? "partial" : region ? "map-needed" : "route-only";
      const best = result.maps.find((m) => m.mapId === result.best);
      return {
        ...base,
        ...offer,
        state,
        covered,
        together: result.error ? 0 : result.together,
        mapId: result.best,
        mapIds: result.maps.filter((m) => m.covered > 0).map((m) => m.mapId),
        damaged: Boolean((best ?? result.maps[0])?.damaged),
        unsupported: Boolean((best ?? result.maps[0])?.unsupported),
      };
    });
}

const STALE_DAYS = 30;
const daysAgo = (iso) => Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
const canDownload = (item) => (item.kind === "page" || item.kind === "pdf") && /^https?:\/\//i.test(item.sourceUrl ?? "");

/**
 * the look over a pack before leaving: every resource as it really is on this computer, and for
 * everything that isn't right the one thing that would fix it.
 *   state: "ok" | "checking" | "attention" (not usable offline yet) | "hint" (works, worth a look)
 *   fix:   refresh (save it again from the web) | add-item (a map that's already here) |
 *          add-region | atlas | add-files | open | drop-missing
 */
function reviewOf(pack, items, routes) {
  const rows = [];
  const add = (item, state, text, fix = null) => rows.push({ itemId: item.id, title: item.title, kind: item.kind, state, text, fix });
  for (const item of items) {
    if (item.kind === "route" && item.available) continue; // below, with the maps
    const problem = item.available ? resourceProblem(item) : "the file is missing";
    if (problem) {
      add(item, "attention", problem, canDownload(item) ? { type: "refresh" } : { type: "add-files" });
      continue;
    }
    if (item.kind === "map") {
      const u = coverage.usable(item);
      if (!u.ok && routes.length) add(item, "attention", u.reason);
      else add(item, "ok", "opens offline");
      continue;
    }
    if (item.kind === "page" && library.textLength(item.id) < 40) {
      add(item, "hint", "hardly any text was saved with this page. open it and see if everything you need is there", { type: "open" });
      continue;
    }
    const age = daysAgo(item.updatedAt ?? item.savedAt);
    if (canDownload(item) && age >= STALE_DAYS) add(item, "hint", `saved ${age} days ago. times and prices may have changed`, { type: "refresh" });
    else add(item, "ok", "opens offline");
  }
  for (const r of routes) {
    const route = items.find((i) => i.id === r.id);
    if (!route?.available) continue; // already listed as missing
    if (r.state === "ready") add(route, "ok", "the whole route is on an offline map");
    else if (r.state === "checking") add(route, "checking", "checking the map along the route");
    else if (r.state === "invalid") add(route, "attention", r.reason, { type: "add-files" });
    else {
      const text = r.state === "partial" ? `only ${percent(r.covered)} of the route is on an offline map` : "there's no offline map for this route in the pack";
      // a map that's already on this computer comes first, then an offered region, then making one
      const here = mapFor(route, pack.items);
      const fix = here ? { type: "add-item", itemId: here.id, label: here.title } : r.regionId ? { type: "add-region", regionId: r.regionId, label: r.regionName } : { type: "atlas" };
      add(route, "attention", text, fix);
    }
  }
  const gone = pack.items.length - items.length;
  if (gone > 0) rows.push({ itemId: null, title: gone === 1 ? "1 entry" : `${gone} entries`, kind: null, state: "attention", text: "no longer in the library", fix: { type: "drop-missing" } });
  const rank = { attention: 0, checking: 1, hint: 2, ok: 3 };
  return rows.sort((a, b) => rank[a.state] - rank[b.state]);
}

/** a map in the library, not in the pack, whose tiles really have all of this route */
function mapFor(route, inPack) {
  const maps = library
    .list()
    .filter((m) => m.kind === "map" && !inPack.includes(m.id) && coverage.usable(m).ok && contains(m.meta.bounds, route.meta.bounds))
    .slice(0, 6);
  return maps.find((m) => {
    const result = coverage.peek(route, [m]);
    return result && !result.error && result.covered >= 1;
  });
}

const percent = (x) => `${Math.max(1, Math.min(99, Math.floor(x * 100)))}%`;

/**
 * pack with its resources and an honest readiness. "ready" only when every file is really on this
 * computer and every route has an offline map in the pack that covers all of it.
 */
function withDetails(pack) {
  const items = pack.items.map((id) => library.get(id)).filter(Boolean);
  const available = items.filter((i) => i.available).length;
  const missing = pack.items.length - items.length; // deleted from the library
  const absent = items.length - available + missing; // listed, but the file isn't here
  const routes = routeCoverage(items);
  const issues = [];
  if (absent > 0) issues.push(absent === 1 ? "1 file is missing" : `${absent} files are missing`);
  // every file that is here must also be usable
  for (const item of items.filter((i) => i.available)) {
    const problem = resourceProblem(item);
    if (problem) issues.push(`${item.title}: ${problem}`);
  }
  const titleOf = (mapId) => items.find((i) => i.id === mapId)?.title ?? "a map";
  // tiles that are in the map but can't be used: damaged, or webp (not supported yet)
  const badTiles = (r) => (r.damaged ? "damaged" : r.unsupported ? "webp, which isn't supported yet" : "");
  for (const r of routes) {
    if (r.state === "partial" && r.mapIds.length > 1) {
      issues.push(`${r.title}: no single map has the whole route. the best, ${titleOf(r.mapId)}, has ${percent(r.covered)}`);
    } else if (r.state === "partial") issues.push(`${r.title}: only ${percent(r.covered)} of the route is on an offline map${badTiles(r) ? `; some of the map's tiles there are ${badTiles(r)}` : ""}`);
    else if (r.state === "map-needed") issues.push(badTiles(r) ? `${r.title}: the map's tiles along it are ${badTiles(r)}` : `${r.title}: add the ${r.regionName} map to use it offline`);
    else if (r.state === "route-only") issues.push(`${r.title}: ${badTiles(r) ? `the map's tiles along it are ${badTiles(r)}` : "no offline map in this pack covers it"}`);
  }
  // maps that can't carry a route (too coarse) are said once, only when the pack has routes
  if (routes.length) {
    for (const m of items.filter((i) => i.kind === "map" && i.available && !i.meta?.error)) {
      const u = coverage.usable(m);
      if (!u.ok) issues.push(`${m.title}: ${u.reason}`);
    }
  }
  const checking = routes.some((r) => r.state === "checking");
  const total = items.length + missing;
  return {
    ...pack,
    resources: items,
    size: items.reduce((sum, i) => sum + (i.available ? i.size || 0 : 0), 0),
    readiness: total === 0 ? "empty" : issues.length > 0 ? "partial" : checking ? "checking" : "ready",
    available,
    total,
    missing: absent,
    routes,
    issues,
    review: reviewOf(pack, items, routes),
  };
}

function list() {
  return load().map(withDetails);
}

/** for menus: no need to look at every file */
const names = () => load().map((p) => ({ id: p.id, name: p.name, items: [...p.items] }));

function get(id) {
  const pack = find(id);
  return pack ? withDetails(pack) : null;
}

function create({ name } = {}) {
  load();
  const pack = {
    id: randomUUID(),
    name: String(name || "new trip").slice(0, 120),
    cover: null, // a library image id, or null for the environment's own look
    notes: "",
    checklist: [],
    items: [],
    sample: false,
    createdAt: now(),
    updatedAt: now(),
  };
  packs.unshift(pack);
  save();
  return withDetails(pack);
}

function update(id, patch) {
  const pack = find(id);
  if (!pack) return null;
  if (typeof patch.name === "string" && patch.name.trim()) pack.name = patch.name.trim().slice(0, 120);
  if (typeof patch.notes === "string") pack.notes = patch.notes.slice(0, 50_000);
  if (patch.cover === null || (typeof patch.cover === "string" && library.get(patch.cover)?.kind === "image")) pack.cover = patch.cover;
  pack.updatedAt = now();
  save();
  return withDetails(pack);
}

function duplicate(id) {
  const pack = find(id);
  if (!pack) return null;
  const copy = { ...structuredClone(pack), id: randomUUID(), name: `${pack.name} copy`.slice(0, 120), sample: false, createdAt: now(), updatedAt: now() };
  packs.unshift(copy);
  save();
  return withDetails(copy);
}

/** takes entries out whose library item doesn't exist any more */
function dropMissing(id) {
  const pack = find(id);
  if (!pack) return null;
  pack.items = pack.items.filter((i) => library.get(i));
  pack.updatedAt = now();
  save();
  return withDetails(pack);
}

/** what "open trip" opens: the pack's readable pages and pdfs, with the live address where it makes sense */
function tripPages(id, online) {
  const pack = find(id);
  if (!pack) return null;
  const items = pack.items.map((i) => library.get(i)).filter(Boolean);
  const pages = items
    .filter((i) => i.kind === "page" || i.kind === "pdf")
    .map((item) => {
      const web = /^https?:\/\//i.test(item.sourceUrl ?? "") ? item.sourceUrl : null;
      const works = item.available && !resourceProblem(item);
      // pdfs don't change like pages do: always the copy, when it's fine
      const live = web && online && (item.kind === "page" || !works) ? web : null;
      return works || live ? { item, live } : null;
    })
    .filter(Boolean);
  const map = items.some((i) => (i.kind === "map" || i.kind === "route") && i.available) ? `fjord://maps?pack=${pack.id}` : null;
  return { pages, map, unusable: items.filter((i) => i.kind === "page" || i.kind === "pdf").length - pages.length };
}

/** deleting a pack keeps its resources in the library */
function remove(id) {
  load();
  const before = packs.length;
  packs = packs.filter((p) => p.id !== id);
  if (packs.length !== before) save();
  return packs.length !== before;
}

function addItems(id, itemIds) {
  const pack = find(id);
  if (!pack) return null;
  for (const itemId of itemIds ?? []) if (library.get(itemId) && !pack.items.includes(itemId)) pack.items.push(itemId);
  pack.updatedAt = now();
  save();
  return withDetails(pack);
}

/** only takes the item out of this pack; the file stays in the library */
function removeItem(id, itemId) {
  const pack = find(id);
  if (!pack) return null;
  pack.items = pack.items.filter((i) => i !== itemId);
  pack.updatedAt = now();
  save();
  return withDetails(pack);
}

function setChecklist(id, checklist) {
  const pack = find(id);
  if (!pack || !Array.isArray(checklist)) return null;
  pack.checklist = checklist
    .slice(0, 200)
    .filter((c) => c && typeof c === "object")
    .map((c) => ({ id: typeof c.id === "string" ? c.id : randomUUID(), text: String(c.text ?? "").slice(0, 300), done: Boolean(c.done) }))
    .filter((c) => c.text.trim());
  pack.updatedAt = now();
  save();
  return withDetails(pack);
}

/** a library item was deleted: drop it from every pack */
function forgetItem(itemId) {
  let changed = false;
  for (const pack of load()) {
    if (pack.items.includes(itemId)) {
      pack.items = pack.items.filter((i) => i !== itemId);
      changed = true;
    }
  }
  if (changed) save();
}

/** an older duplicate in the library was folded into another item: packs follow */
function replaceItem(oldId, newId) {
  let changed = false;
  for (const pack of load()) {
    if (!pack.items.includes(oldId)) continue;
    pack.items = [...new Set(pack.items.map((i) => (i === oldId ? newId : i)))];
    changed = true;
  }
  if (changed) save();
}

// ---------- sharing a pack as one file ----------

/** where a Fjord Atlas map came from, as plain bounded values (it travels in pack files both ways) */
function atlasProvenance(a) {
  const text = (v, max = 200) => String(v ?? "").slice(0, max);
  const bbox = Array.isArray(a.bbox) && a.bbox.length === 4 && a.bbox.every((v) => Number.isFinite(Number(v))) ? a.bbox.map(Number) : undefined;
  return {
    sourceId: text(a.sourceId, 60),
    sourceName: text(a.sourceName),
    provider: text(a.provider, 80),
    ...(a.sourceUrl && /^https:\/\//.test(String(a.sourceUrl)) ? { sourceUrl: text(a.sourceUrl, 300) } : {}),
    ...(bbox ? { bbox } : {}),
    ...(Number.isInteger(a.maxzoom) ? { maxzoom: a.maxzoom } : {}),
    ...(["standard", "detailed"].includes(a.detail) ? { detail: a.detail } : {}),
    dataDate: text(a.dataDate, 10),
    basemapVersion: text(a.basemapVersion, 20),
    createdAt: text(a.createdAt, 30),
    extractor: text(a.extractor, 40),
  };
}

async function exportTo(id, target) {
  const pack = get(id);
  if (!pack) return { ok: false, error: "pack not found" };
  // the whole pack is built in memory (base64 inside compressed json): check the size first
  const rawBytes = pack.resources.reduce((sum, i) => sum + (i.kind === "note" || !i.available ? 0 : i.size || 0), 0);
  if (rawBytes > MAX_EXPORT_BYTES) {
    const mb = (n) => `${Math.round(n / 1024 / 1024)} MB`;
    return { ok: false, error: `this pack is too big to share as one file: its files add up to ${mb(rawBytes)}, the limit is ${mb(MAX_EXPORT_BYTES)}. leave out the largest map and share it separately` };
  }
  const resources = [];
  for (const item of pack.resources) {
    const source = item.kind === "note" ? null : library.filePath(item.id);
    if (item.kind !== "note" && (!source || !fs.existsSync(source))) continue; // only what's really there
    resources.push({
      file: source,
      ref: item.id,
      kind: item.kind,
      fileType: item.fileType,
      title: item.title,
      sourceUrl: item.sourceUrl,
      savedAt: item.savedAt,
      tags: item.tags,
      ...(item.meta?.regionId ? { regionId: item.meta.regionId } : {}),
      ...(item.meta?.atlas ? { atlas: atlasProvenance(item.meta.atlas), license: String(item.meta.license ?? "").slice(0, 400) } : {}),
      body: item.kind === "note" ? item.body ?? "" : undefined,
      // a kept passage: older versions show the note's text, which has it too
      ...(item.kind === "note" && item.meta?.quote ? { quote: item.meta.quote, from: item.meta.fromItem ?? null } : {}),
    });
  }
  const head = {
    format: PACK_FORMAT,
    version: VERSION,
    exportedAt: now(),
    pack: { name: pack.name, notes: pack.notes, checklist: pack.checklist, cover: pack.cover },
  };
  // the same gzip-compressed json as always, written piece by piece: the files are read in chunks
  // and never held in memory all at once, and the window stays responsive while it's written
  const part = `${target}.part`;
  let size = 0;
  try {
    await pipeline(
      () => manifestChunks(head, resources),
      zlib.createGzip(),
      async function* limit(source) {
        for await (const chunk of source) {
          size += chunk.length;
          if (size > MAX_PACK_FILE) throw Object.assign(new Error("too big"), { tooBig: true });
          yield chunk;
        }
      },
      fs.createWriteStream(part),
    );
    await fsp.rename(part, target);
  } catch (error) {
    await fsp.rm(part, { force: true }).catch(() => {});
    return { ok: false, error: error?.tooBig ? "this pack is too big to share as one file (300 MB max)" : "the pack couldn't be written there" };
  }
  return { ok: true, size, resources: resources.length };
}

/** the manifest json, with each file's bytes as base64 in its "data" field */
async function* manifestChunks(head, resources) {
  yield `${JSON.stringify(head).slice(0, -1)},"resources":[`;
  for (const [i, { file, ...fields }] of resources.entries()) {
    const json = JSON.stringify(fields);
    yield (i > 0 ? "," : "") + (file ? `${json.slice(0, -1)},"data":"` : json);
    if (!file) continue;
    const input = await fsp.open(file, "r");
    try {
      // whole chunks of a multiple of 3 bytes, so the base64 pieces join up without padding between them
      const chunk = Buffer.alloc(3 * 256 * 1024);
      for (;;) {
        let filled = 0;
        while (filled < chunk.length) {
          const { bytesRead } = await input.read(chunk, filled, chunk.length - filled, null);
          if (bytesRead === 0) break;
          filled += bytesRead;
        }
        if (filled > 0) yield chunk.toString("base64", 0, filled);
        if (filled < chunk.length) break;
      }
    } finally {
      await input.close();
    }
    yield '"}';
  }
  yield "]}";
}

async function importFrom(source) {
  const stat = await fsp.stat(source);
  if (stat.size > MAX_PACK_FILE) return { ok: false, error: "this file is too big (300 MB max)" };
  let manifest;
  try {
    // unpacked off the main thread: a big pack doesn't freeze the window
    const raw = await promisify(zlib.gunzip)(await fsp.readFile(source), { maxOutputLength: MAX_PACK_CONTENT });
    manifest = JSON.parse(raw.toString("utf8"));
  } catch {
    return { ok: false, error: "this isn't a fjord ranger trip pack" };
  }
  if (manifest?.format !== PACK_FORMAT || typeof manifest.version !== "number") return { ok: false, error: "this isn't a fjord ranger trip pack" };
  if (manifest.version > VERSION) return { ok: false, error: "this pack was made by a newer fjord ranger" };
  const resources = Array.isArray(manifest.resources) ? manifest.resources.slice(0, MAX_RESOURCES) : [];

  // each file goes through the normal library import (allowed types, size limit, own file names)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fjordpack-"));
  const idMap = new Map();
  const notes = [];
  try {
    for (const r of resources) {
      if (r.kind === "note") {
        notes.push(r);
        idMap.set(r.ref, null); // keeps its place; made below, once the page it's from has its new id
        continue;
      }
      const ext = String(r.fileType ?? "").toLowerCase();
      if (!/^[a-z0-9]{1,8}$/.test(ext) || typeof r.data !== "string") continue;
      // never trust names from the file: write to our own temporary name
      const temp = path.join(tmp, `${randomUUID()}.${ext === "mhtml" ? "mhtml" : ext}`);
      const data = Buffer.from(r.data, "base64");
      fs.writeFileSync(temp, data);
      if (r.kind === "map" || ext === "pmtiles") {
        // the same map file is already in the library (for example the innsbruck region): use it, don't copy it again
        const sha256 = crypto.createHash("sha256").update(data).digest("hex");
        const same = library.list().find((i) => i.kind === "map" && i.available && i.size === data.length && i.meta?.sha256 === sha256);
        if (same) {
          idMap.set(r.ref, same.id);
          continue;
        }
        const item = await library.addFile(temp, { title: r.title, sourceUrl: r.sourceUrl, savedAt: r.savedAt });
        if (!item) continue;
        const region = maps.catalog().find((g) => g.sha256 === sha256);
        const atlas = !region && r.atlas && typeof r.atlas === "object" ? { ...atlasProvenance(r.atlas), fromPack: true } : null;
        library.setMeta(item.id, {
          sha256,
          ...(region ? { regionId: region.id, dataDate: region.dataDate, license: region.license } : {}),
          ...(atlas ? { atlas, license: String(r.license ?? "").slice(0, 400) } : {}),
        });
        idMap.set(r.ref, item.id);
        continue;
      }
      const item = ext === "mhtml" ? await importPage(temp, r) : await library.addFile(temp, { title: r.title, sourceUrl: r.sourceUrl, savedAt: r.savedAt });
      if (item) idMap.set(r.ref, item.id);
    }
    for (const r of notes) {
      const note = library.createNote({
        title: String(r.title ?? "note"),
        body: String(r.body ?? ""),
        sourceUrl: String(r.sourceUrl ?? ""),
        quote: typeof r.quote === "string" ? r.quote : "",
        fromItem: idMap.get(r.from) ?? null,
      });
      idMap.set(r.ref, note.id);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  const info = manifest.pack ?? {};
  const pack = create({ name: String(info.name ?? "imported trip") });
  const stored = find(pack.id);
  stored.notes = String(info.notes ?? "").slice(0, 50_000);
  stored.items = [...idMap.values()];
  stored.cover = info.cover && idMap.has(info.cover) ? idMap.get(info.cover) : null;
  setChecklist(pack.id, Array.isArray(info.checklist) ? info.checklist : []);
  return { ok: true, pack: get(pack.id), skipped: resources.length - idMap.size };
}

/** saved web pages inside a pack are mhtml files; the library only accepts them from chromium, so add them directly */
async function importPage(temp, r) {
  return library.addSnapshot(temp, { title: r.title, sourceUrl: r.sourceUrl, savedAt: r.savedAt });
}

// ---------- the optional sample pack (harmless example content, clearly marked) ----------

function sampleGpx() {
  // a small made-up loop, only to show how routes look; not a real trail
  const center = [47.2692, 11.4041];
  const points = Array.from({ length: 60 }, (_v, i) => {
    const a = (i / 59) * Math.PI * 2;
    return [center[0] + 0.012 * Math.sin(a), center[1] + 0.02 * Math.cos(a) + 0.004 * Math.sin(3 * a)];
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Fjord Ranger sample">
  <metadata><name>demo loop, innsbruck</name><desc>a made-up demo line for trying out maps and trip packs. not a real trail and not a recommended hiking route</desc></metadata>
  <wpt lat="${points[0][0]}" lon="${points[0][1]}"><name>start</name></wpt>
  <trk><name>demo loop, innsbruck</name><trkseg>
${points.map(([lat, lon]) => `    <trkpt lat="${lat.toFixed(5)}" lon="${lon.toFixed(5)}"></trkpt>`).join("\n")}
  </trkseg></trk>
</gpx>
`;
}

async function createSample() {
  const there = load().find((p) => p.sample);
  if (there) return withDetails(there);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fjord-sample-"));
  try {
    const gpxFile = path.join(tmp, "sample-loop.gpx");
    fs.writeFileSync(gpxFile, sampleGpx());
    // the sample is there once: its parts are used again when only the pack was deleted
    const kept = (kind) => library.list().find((i) => i.kind === kind && i.meta?.sample && i.available);
    const mark = (item) => item && library.setMeta(item.id, { sample: true });
    const route = kept("route") ?? mark(await library.addFile(gpxFile, { title: "demo loop, innsbruck (not a real trail)" }));
    const pageFile = path.join(tmp, "sample-page.mhtml");
    fs.writeFileSync(pageFile, samplePage.samplePage());
    const page = kept("page") ?? mark(await library.addSnapshot(pageFile, { title: samplePage.TITLE }));
    // the real offline map of innsbruck that ships with fjord ranger (verified before it is added)
    const map = await maps.install("innsbruck");
    const note =
      kept("note") ??
      library.createNote({
        title: "about this sample",
        body: "this is a sample trip pack. it shows how a pack keeps a map, a route, saved pages, documents, notes and a checklist together for use without internet. the map is real (openstreetmap data of innsbruck). the route is a made-up demo line, not a trail and not a recommendation, and the saved page was written for this sample. delete the sample whenever you like; the map stays in your library.",
        sample: true,
      });
    const pack = create({ name: "sample: innsbruck" });
    const stored = find(pack.id);
    stored.sample = true;
    stored.notes = "try it: turn off your wi-fi and press open trip. everything here still works.";
    stored.items = [map.ok ? map.item.id : null, route?.id, page?.id, note.id].filter(Boolean);
    save();
    // nothing is ticked off for you: the pack itself says whether the map really covers the route
    return setChecklist(pack.id, [
      { text: "water", done: false },
      { text: "rain jacket", done: false },
      { text: "check that the pack says ready offline", done: false },
    ]);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/** the sample pack goes, with the parts made for it that no other pack uses. the map is a real one and stays */
async function removeSample(id) {
  const pack = find(id);
  if (!pack?.sample) return false;
  const made = pack.items.filter((i) => library.get(i)?.meta?.sample && !load().some((p) => p.id !== id && p.items.includes(i)));
  remove(id);
  for (const item of made) await library.remove(item);
  return true;
}

/** documents for the search index */
function indexDocs() {
  return load().map((p) => ({
    id: `pack:${p.id}`,
    title: p.name,
    body: [p.notes, ...p.checklist.map((c) => c.text)].join(" "),
    url: "",
    meta: { packId: p.id, kind: "pack", time: Date.parse(p.updatedAt) || 0, available: true },
  }));
}

function clearAll() {
  packs = [];
  fs.rmSync(file(), { force: true });
}

module.exports = {
  list,
  names,
  get,
  create,
  update,
  duplicate,
  remove,
  removeSample,
  dropMissing,
  tripPages,
  addItems,
  removeItem,
  setChecklist,
  forgetItem,
  replaceItem,
  exportTo,
  importFrom,
  createSample,
  indexDocs,
  clearAll,
  setOnChange: (fn) => {
    onChange = fn;
  },
};
