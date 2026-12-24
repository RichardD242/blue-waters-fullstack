// Trip Packs: a local collection of library resources for one journey, plus a checklist and notes.
//   <userData>/packs.json   { version, packs: [...] }   (atomic writes)
// Packs only reference library items by id; removing an item from a pack never deletes the file.
// A pack can be shared as one ".fjordpack" file: gzip-compressed json with a versioned manifest
// and the bundled resources. Imports are validated (size limits, types, no paths are ever trusted).

const { app } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const zlib = require("node:zlib");
const os = require("node:os");
const { randomUUID } = require("node:crypto");
const library = require("./library.cjs");

const VERSION = 1;
const PACK_FORMAT = "fjord-ranger-trip-pack";
const MAX_PACK_FILE = 300 * 1024 * 1024; // compressed
const MAX_PACK_CONTENT = 600 * 1024 * 1024; // uncompressed
const MAX_RESOURCES = 200;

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
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(`${file()}.tmp`, JSON.stringify({ version: VERSION, packs }, null, 2));
  fs.renameSync(`${file()}.tmp`, file());
  onChange();
}

const now = () => new Date().toISOString();
const find = (id) => load().find((p) => p.id === id) ?? null;

const contains = (a, b) => a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3];
const overlaps = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
const validBounds = (b) => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite);

const KINDS = ["page", "pdf", "document", "note", "route", "map", "image"];

/** why a resource that is on this computer still can't be used offline, or null */
function resourceProblem(item) {
  if (!KINDS.includes(item.kind)) return "this kind of file isn't supported";
  if (item.kind !== "note" && !(item.size > 0)) return "the file is empty";
  if (item.meta?.error) return item.meta.error;
  if (item.kind === "route" && (!(item.meta?.points > 0) || !validBounds(item.meta?.bounds))) return "this file has no usable track or route";
  if (item.kind === "map" && !validBounds(item.meta?.bounds)) return "this map has no area information, so it can't be shown";
  if (item.kind === "pdf" && item.meta?.text === "unreadable") return "this pdf couldn't be read, it may be damaged";
  return null;
}

/** does a map in this pack cover each route? "full" | "partial" | "none" */
function routeCoverage(items) {
  const maps = items.filter((i) => i.kind === "map" && i.available && !i.meta?.error && validBounds(i.meta?.bounds));
  return items
    .filter((i) => i.kind === "route" && validBounds(i.meta?.bounds))
    .map((route) => {
      const full = maps.find((m) => contains(m.meta.bounds, route.meta.bounds));
      const part = full ? null : maps.find((m) => overlaps(m.meta.bounds, route.meta.bounds));
      const map = full ?? part;
      return { id: route.id, title: route.title, coverage: full ? "full" : part ? "partial" : "none", map: map ? { id: map.id, title: map.title } : null };
    });
}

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
  for (const r of routes) {
    if (r.coverage === "none") issues.push(`${r.title} has no offline map in this pack`);
    else if (r.coverage === "partial") issues.push(`${r.map.title} covers only part of ${r.title}`);
  }
  const total = items.length + missing;
  return {
    ...pack,
    resources: items,
    size: items.reduce((sum, i) => sum + (i.available ? i.size || 0 : 0), 0),
    readiness: total === 0 ? "empty" : issues.length === 0 ? "ready" : "partial",
    available,
    total,
    missing: absent,
    routes,
    issues,
  };
}

function list() {
  return load().map(withDetails);
}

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

async function exportTo(id, target) {
  const pack = get(id);
  if (!pack) return { ok: false, error: "pack not found" };
  const resources = [];
  for (const item of pack.resources) {
    const source = item.kind === "note" ? null : library.filePath(item.id);
    if (item.kind !== "note" && (!source || !fs.existsSync(source))) continue; // only what's really there
    resources.push({
      ref: item.id,
      kind: item.kind,
      fileType: item.fileType,
      title: item.title,
      sourceUrl: item.sourceUrl,
      savedAt: item.savedAt,
      tags: item.tags,
      body: item.kind === "note" ? item.body ?? "" : undefined,
      data: source ? fs.readFileSync(source).toString("base64") : undefined,
    });
  }
  const manifest = {
    format: PACK_FORMAT,
    version: VERSION,
    exportedAt: now(),
    pack: { name: pack.name, notes: pack.notes, checklist: pack.checklist, cover: pack.cover },
    resources,
  };
  const zipped = zlib.gzipSync(Buffer.from(JSON.stringify(manifest)));
  if (zipped.length > MAX_PACK_FILE) return { ok: false, error: "this pack is too big to share as one file (300 MB max)" };
  fs.writeFileSync(`${target}.part`, zipped);
  fs.renameSync(`${target}.part`, target);
  return { ok: true, size: zipped.length, resources: resources.length };
}

async function importFrom(source) {
  const stat = fs.statSync(source);
  if (stat.size > MAX_PACK_FILE) return { ok: false, error: "this file is too big (300 MB max)" };
  let manifest;
  try {
    const raw = zlib.gunzipSync(fs.readFileSync(source), { maxOutputLength: MAX_PACK_CONTENT });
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
  try {
    for (const r of resources) {
      if (r.kind === "note") {
        const note = library.createNote({ title: String(r.title ?? "note"), body: String(r.body ?? "") });
        idMap.set(r.ref, note.id);
        continue;
      }
      const ext = String(r.fileType ?? "").toLowerCase();
      if (!/^[a-z0-9]{1,8}$/.test(ext) || typeof r.data !== "string") continue;
      // never trust names from the file: write to our own temporary name
      const temp = path.join(tmp, `${randomUUID()}.${ext === "mhtml" ? "mhtml" : ext}`);
      fs.writeFileSync(temp, Buffer.from(r.data, "base64"));
      const item = ext === "mhtml" ? await importPage(temp, r) : await library.addFile(temp, { title: r.title, sourceUrl: r.sourceUrl, savedAt: r.savedAt });
      if (item) idMap.set(r.ref, item.id);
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
  <metadata><name>sample loop route</name><desc>a made-up example route for trying out trip packs, not a real trail</desc></metadata>
  <wpt lat="${points[0][0]}" lon="${points[0][1]}"><name>start</name></wpt>
  <trk><name>sample loop route</name><trkseg>
${points.map(([lat, lon]) => `    <trkpt lat="${lat.toFixed(5)}" lon="${lon.toFixed(5)}"></trkpt>`).join("\n")}
  </trkseg></trk>
</gpx>
`;
}

async function createSample() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fjord-sample-"));
  try {
    const gpxFile = path.join(tmp, "sample-loop.gpx");
    fs.writeFileSync(gpxFile, sampleGpx());
    const route = await library.addFile(gpxFile, { title: "sample loop route" });
    const note = library.createNote({
      title: "about this sample",
      body: "this is a sample trip pack. it shows how a pack keeps routes, saved pages, documents, notes and a checklist together, ready to use without internet. the route is made up. delete the pack whenever you like; its resources stay in your library until you delete them there.",
    });
    const pack = create({ name: "sample: day hike" });
    const stored = find(pack.id);
    stored.sample = true;
    stored.notes = "add your own saved pages, pdfs and maps to see what the pack looks like with real resources.";
    stored.items = [route?.id, note.id].filter(Boolean);
    save();
    return setChecklist(pack.id, [
      { text: "water", done: false },
      { text: "rain jacket", done: false },
      { text: "save the route and map for offline use", done: true },
    ]);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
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
  get,
  create,
  update,
  duplicate,
  remove,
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
