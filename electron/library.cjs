// The Offline Library: everything the user deliberately saved to this computer.
//   <userData>/library/index.json      { version, items: [...] }   (atomic writes)
//   <userData>/library/<id>.<ext>      the resource itself (mhtml, pdf, txt, md, html, gpx, mbtiles, …)
//   <userData>/library/<id>.txt        readable text for search, when it can be extracted
// Older versions kept saved pages in <userData>/offline; those are moved here once (no copies).

const { app, net } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const { randomUUID } = require("node:crypto");
const { pathToFileURL, fileURLToPath } = require("node:url");
const pdfText = require("./pdf-text.cjs");
const pmtilesFile = require("./pmtiles-file.cjs");
const fileCheck = require("./file-check.cjs");
const mhtml = require("./mhtml.cjs");
const { writeFileAtomic } = require("./atomic-file.cjs");

const VERSION = 1;
const MAX_IMPORT_BYTES = 500 * 1024 * 1024;
const MAX_TEXT = 1_000_000;

const KIND_BY_EXT = {
  mhtml: "page",
  pdf: "pdf",
  txt: "document",
  md: "document",
  html: "document",
  htm: "document",
  gpx: "route",
  mbtiles: "map",
  pmtiles: "map",
  png: "image",
  jpg: "image",
  jpeg: "image",
  webp: "image",
};
const IMPORT_EXTENSIONS = Object.keys(KIND_BY_EXT).filter((ext) => ext !== "mhtml");

const dir = () => path.join(app.getPath("userData"), "library");
const indexFile = () => path.join(dir(), "index.json");
const legacyDir = () => path.join(app.getPath("userData"), "offline");

let items = null;
let bySource = null; // address -> item, built when it's asked for
let onChange = () => {};
let onReplaced = () => {}; // (oldId, newId): an older duplicate was folded into an existing item

// ---------- storage ----------

function writeIndex() {
  bySource = null;
  writeAtomic(indexFile(), JSON.stringify({ version: VERSION, items }, null, 2));
}

function load() {
  if (items) return items;
  try {
    const data = JSON.parse(fs.readFileSync(indexFile(), "utf8"));
    items = Array.isArray(data.items) ? data.items : [];
  } catch {
    items = [];
  }
  migrateLegacy();
  migrateSidecars();
  setImmediate(backfillPdfs);
  return items;
}

/** saved pages from the old <userData>/offline folder move into the library once */
function migrateLegacy() {
  const oldIndex = path.join(legacyDir(), "index.json");
  if (!fs.existsSync(oldIndex)) return;
  let old = [];
  try {
    old = JSON.parse(fs.readFileSync(oldIndex, "utf8"));
  } catch {
    return;
  }
  fs.mkdirSync(dir(), { recursive: true });
  for (const entry of Array.isArray(old) ? old : []) {
    if (!entry?.id || !entry.file || items.some((i) => i.id === entry.id)) continue;
    const from = path.join(legacyDir(), path.basename(entry.file));
    const to = path.join(dir(), `${entry.id}.mhtml`);
    try {
      if (fs.existsSync(from)) fs.renameSync(from, to);
    } catch {
      continue; // leave it where it is; nothing is deleted
    }
    const item = {
      id: entry.id,
      kind: "page",
      fileType: "mhtml",
      title: entry.title || entry.url,
      sourceUrl: entry.url ?? "",
      file: path.basename(to),
      size: entry.size ?? 0,
      savedAt: entry.savedAt ?? new Date().toISOString(),
      tags: [],
    };
    try {
      writeText(item, extractMhtmlText(fs.readFileSync(to, "latin1")));
    } catch {}
    items.push(item);
  }
  writeIndex();
  fs.renameSync(oldIndex, `${oldIndex}.migrated`);
}

const filePath = (item) => (item.file ? path.join(dir(), path.basename(item.file)) : null);
// search text lives in its own sidecar, never next to (or on top of) an imported .txt file
const textPath = (item) => path.join(dir(), `${item.id}.search.txt`);
const oldTextPath = (item) => path.join(dir(), `${item.id}.txt`);

/** write a file so a failure never leaves a half-written file in place of a working one */
function writeAtomic(file, data) {
  writeFileAtomic(file, data, { suffix: ".part", durable: file === indexFile() });
}

function writeText(item, text) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
  if (clean) writeAtomic(textPath(item), clean);
  else fs.rmSync(textPath(item), { force: true });
}

/** older versions kept the search text in <id>.txt; move it, except where that is the user's own .txt */
function migrateSidecars() {
  for (const item of items) {
    if (item.fileType === "txt") continue;
    const old = oldTextPath(item);
    try {
      if (fs.existsSync(old) && !fs.existsSync(textPath(item))) fs.renameSync(old, textPath(item));
    } catch {}
  }
}

function readText(item) {
  try {
    return fs.readFileSync(textPath(item), "utf8");
  } catch {
    return "";
  }
}

/** is the file really on disk? */
function isAvailable(item) {
  if (item.kind === "note") return true;
  const file = filePath(item);
  return Boolean(file && fs.existsSync(file));
}

function publicItem(item) {
  return { ...item, available: isAvailable(item), fileUrl: filePath(item) ? pathToFileURL(filePath(item)).href : null };
}

function list() {
  return load().map(publicItem);
}

// ---------- the same page, saved before? ----------

const TRACKING = /^(utm_\w+|fbclid|gclid|mc_eid|igshid)$/i;

/** two addresses with the same key show the same page: no #section, no tracking, no sign-in in the address */
function pageKey(address) {
  try {
    const u = new URL(address);
    u.username = "";
    u.password = "";
    if (!/^#[!/]/.test(u.hash)) u.hash = ""; // #/ and #! addresses are pages of their own
    for (const name of [...u.searchParams.keys()]) if (TRACKING.test(name)) u.searchParams.delete(name);
    return u.href;
  } catch {
    return String(address);
  }
}

/** an address as it may be kept: a name and password in it are never stored */
function safeAddress(address) {
  try {
    const u = new URL(address);
    if (!u.username && !u.password) return address;
    u.username = "";
    u.password = "";
    return u.href;
  } catch {
    return address;
  }
}

function findSource(address) {
  load();
  if (!bySource) {
    bySource = new Map();
    // the newest comes first in the library and wins
    for (const i of items) if ((i.kind === "page" || i.kind === "pdf") && i.sourceUrl && !bySource.has(pageKey(i.sourceUrl))) bySource.set(pageKey(i.sourceUrl), i);
  }
  return bySource.get(pageKey(address)) ?? null;
}

/** the saved copy of a web address that can really be opened, or null */
function savedCopy(address) {
  if (!/^https?:/i.test(String(address))) return null;
  const item = findSource(address);
  return item && !problem(item) ? publicItem(item) : null;
}

/** what's wrong with an item's file on this computer, or null */
function problem(item) {
  if (item.kind === "note") return null;
  const file = filePath(item);
  return file ? fileCheck.problem(file, item) : "the file is missing";
}

function get(id) {
  const item = load().find((i) => i.id === id);
  return item ? publicItem(item) : null;
}

function changed(item, removed = false) {
  writeIndex();
  onChange(item, removed);
}

// ---------- text extraction (no external tools) ----------

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function htmlToText(html) {
  return String(html)
    .replace(/<(script|style|noscript|template)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, c) => {
      const l = c.toLowerCase();
      if (l in ENTITIES) return ENTITIES[l];
      if (l.startsWith("#x")) return String.fromCodePoint(parseInt(l.slice(2), 16) || 32);
      if (l.startsWith("#")) return String.fromCodePoint(parseInt(l.slice(1), 10) || 32);
      return m;
    });
}

/** first text/html part of an mhtml file, quoted-printable or base64 decoded */
function extractMhtmlText(raw) {
  const match = raw.match(/Content-Type:\s*text\/html[\s\S]*?\r?\n\r?\n([\s\S]*?)(?:\r?\n------|$)/i);
  if (!match) return "";
  const header = raw.slice(Math.max(0, match.index), match.index + 400);
  let body = match[1];
  if (/Content-Transfer-Encoding:\s*quoted-printable/i.test(header)) {
    const bytes = body
      .replace(/=\r?\n/g, "")
      .replace(/=([0-9A-F]{2})/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
    body = Buffer.from(bytes, "latin1").toString("utf8");
  } else if (/Content-Transfer-Encoding:\s*base64/i.test(header)) {
    body = Buffer.from(body.replace(/\s+/g, ""), "base64").toString("utf8");
  }
  return htmlToText(body);
}

/** gpx: name, description, waypoint names, number of points, length and bounds */
const MAX_LINE_POINTS = 4000;
const cdata = (s) => String(s ?? "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim();
const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"));
  return m ? Number(m[1] ?? m[2]) : NaN;
};

/**
 * gpx 1.0 / 1.1: tracks (every segment on its own, so gaps don't count as distance), routes and
 * waypoints. attributes in any order and quoting; elevation gain when the file has elevations.
 */
function readGpx(text, { withLine = false } = {}) {
  const src = String(text ?? "");
  // the gpx's own name: metadata first, then the first track or route
  const nameOf = (block) => htmlToText(cdata(block.match(/<name\b[^>]*>([\s\S]*?)<\/name>/i)?.[1]));
  const head = src.match(/<metadata\b[\s\S]*?<\/metadata>/i)?.[0] ?? "";
  const firstTrack = src.match(/<(trk|rte)\b[\s\S]*?<\/\1>/i)?.[0] ?? "";
  const name = nameOf(head) || nameOf(firstTrack.replace(/<(trkseg|rtept)\b[\s\S]*/i, ""));
  const description = htmlToText(cdata((head || firstTrack).match(/<desc\b[^>]*>([\s\S]*?)<\/desc>/i)?.[1]));

  // segments: each <trkseg>, and each <rte>
  const blocks = [...src.matchAll(/<trkseg\b[\s\S]*?<\/trkseg>/gi), ...src.matchAll(/<rte\b[\s\S]*?<\/rte>/gi)].map((m) => m[0]);
  const segments = blocks
    .map((block) =>
      [...block.matchAll(/<(?:trkpt|rtept)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:trkpt|rtept)>)/gi)]
        .map((m) => {
          const ele = Number(m[2]?.match(/<ele\b[^>]*>([^<]*)<\/ele>/i)?.[1]);
          return { lat: attr(m[1], "lat"), lon: attr(m[1], "lon"), ele: Number.isFinite(ele) ? ele : null };
        })
        .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180),
    )
    .filter((s) => s.length > 0);

  let km = 0;
  let ascent = 0;
  let hasEle = false;
  let count = 0;
  let minLat = Infinity, minLon = Infinity, maxLat = -Infinity, maxLon = -Infinity;
  for (const seg of segments) {
    let lastEle = null;
    for (let i = 0; i < seg.length; i++) {
      const p = seg[i];
      count++;
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lon < minLon) minLon = p.lon;
      if (p.lon > maxLon) maxLon = p.lon;
      if (i > 0) km += haversine([seg[i - 1].lat, seg[i - 1].lon], [p.lat, p.lon]);
      if (p.ele !== null) {
        hasEle = true;
        // ignore gps noise below 2 m
        if (lastEle !== null && p.ele - lastEle > 2) ascent += p.ele - lastEle;
        if (lastEle === null || Math.abs(p.ele - lastEle) > 2) lastEle = p.ele;
      }
    }
  }
  const waypoints = [...src.matchAll(/<wpt\b[\s\S]*?<\/wpt>/gi)].map((m) => nameOf(m[0])).filter(Boolean);

  const info = {
    name,
    description,
    waypoints,
    points: count,
    segments: segments.length,
    km: Math.round(km * 10) / 10,
    ascent: hasEle ? Math.round(ascent) : null,
    bounds: count ? [minLon, minLat, maxLon, maxLat] : null,
  };
  if (withLine) {
    const all = segments.flat();
    const step = Math.max(1, Math.ceil(all.length / MAX_LINE_POINTS));
    info.line = all.filter((_p, i) => i % step === 0 || i === all.length - 1).map((p) => [p.lat, p.lon]);
    // each segment on its own: the gap between two track segments is not part of the route
    info.parts = segments.map((seg) => seg.filter((_p, i) => i % step === 0 || i === seg.length - 1).map((p) => [p.lat, p.lon]));
  }
  return info;
}

function haversine([lat1, lon1], [lat2, lon2]) {
  const rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** mbtiles: the metadata table (name, attribution, bounds, zoom, format) */
function readMbtiles(file) {
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    let meta = {};
    try {
      meta = Object.fromEntries(db.prepare("SELECT name, value FROM metadata").all().map((r) => [String(r.name), String(r.value ?? "")]));
    } catch {
      // some tools write no metadata table: everything below is worked out from the tiles
    }
    const zooms = db.prepare("SELECT MIN(zoom_level) AS lo, MAX(zoom_level) AS hi, COUNT(*) AS n FROM tiles").get();
    if (!zooms || !zooms.n) return { error: "this map file has no tiles" };
    let minzoom = Number.parseInt(meta.minzoom, 10);
    let maxzoom = Number.parseInt(meta.maxzoom, 10);
    if (!Number.isFinite(minzoom)) minzoom = Number(zooms.lo);
    if (!Number.isFinite(maxzoom)) maxzoom = Number(zooms.hi);

    // the area: from the metadata when it makes sense, otherwise from the tiles at the most detailed zoom
    let bounds = String(meta.bounds ?? "").split(",").map(Number);
    const sane = bounds.length === 4 && bounds.every(Number.isFinite) && bounds[0] < bounds[2] && bounds[1] < bounds[3] && bounds[0] >= -180 && bounds[2] <= 180 && bounds[1] >= -86 && bounds[3] <= 86;
    if (!sane) {
      const z = Number(zooms.hi);
      const r = db.prepare("SELECT MIN(tile_column) AS x0, MAX(tile_column) AS x1, MIN(tile_row) AS y0, MAX(tile_row) AS y1 FROM tiles WHERE zoom_level = ?").get(z);
      const n = 2 ** z;
      const lon = (x) => (x / n) * 360 - 180;
      const lat = (tmsRow) => {
        const y = n - tmsRow; // tms rows count from the south
        return (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
      };
      bounds = [lon(r.x0), lat(r.y0), lon(r.x1 + 1), lat(r.y1 + 1)].map((v) => Math.round(v * 1e5) / 1e5);
    }

    // only picture tiles can be drawn; vector tiles (pbf) need a style this browser doesn't have
    let format = String(meta.format ?? "").toLowerCase();
    if (!format) {
      const tile = db.prepare("SELECT tile_data FROM tiles LIMIT 1").get()?.tile_data;
      const head = tile ? Buffer.from(tile).subarray(0, 4) : Buffer.alloc(0);
      format = head[0] === 0x89 ? "png" : head[0] === 0xff ? "jpg" : head.toString("latin1").startsWith("RIFF") ? "webp" : head[0] === 0x1f ? "pbf" : "";
    }
    const vector = format === "pbf" || format === "mvt";
    const webp = format === "webp";
    return {
      name: meta.name ?? "",
      description: meta.description ?? "",
      attribution: meta.attribution ?? "",
      format,
      bounds,
      minzoom,
      maxzoom,
      tiles: Number(zooms.n),
      ...(vector ? { error: "this is a vector map (pbf). as .mbtiles fjord ranger shows picture maps (png or jpg); vector maps work as protomaps .pmtiles" } : {}),
      ...(webp ? { error: "webp picture maps aren't supported yet; picture maps need png or jpg tiles" } : {}),
    };
  } finally {
    db.close();
  }
}

/** one tile of an mbtiles map (z/x/y in the usual "xyz" scheme; mbtiles stores tms rows) */
const tileDbs = new Map();
function mbtilesDb(id) {
  const item = load().find((i) => i.id === id && i.kind === "map" && i.fileType === "mbtiles");
  if (!item) return null;
  // a replaced file (restore, re-import) gets a fresh connection
  const st = fs.statSync(filePath(item));
  let entry = tileDbs.get(id);
  if (entry && (entry.mtimeMs !== st.mtimeMs || entry.size !== st.size)) {
    entry.db.close();
    entry = null;
  }
  if (!entry) {
    const { DatabaseSync } = require("node:sqlite");
    const db = new DatabaseSync(filePath(item), { readOnly: true });
    // prepared once per file: a map view asks for hundreds of tiles
    entry = { db, tile: db.prepare("SELECT tile_data FROM tiles WHERE zoom_level = ? AND tile_column = ? AND tile_row = ?"), mtimeMs: st.mtimeMs, size: st.size };
    tileDbs.set(id, entry);
  }
  return entry;
}

function readTile(id, z, x, y) {
  const entry = mbtilesDb(id);
  if (!entry) return null;
  const row = entry.tile.get(z, x, (1 << z) - 1 - y);
  return row ? Buffer.from(row.tile_data) : null;
}

/** the tile at z/x/y for the coverage check: { bytes }, { missing: true } or { damaged: true } (unreadable database) */
function mbtilesTile(id, z, x, y) {
  try {
    const bytes = readTile(id, z, x, y);
    return bytes && bytes.length > 0 ? { bytes } : { missing: true };
  } catch {
    return { damaged: true };
  }
}

function closeTiles(id) {
  tileDbs.get(id)?.db.close();
  tileDbs.delete(id);
}

// ---------- adding things ----------

function newItem(fields) {
  return { id: randomUUID(), tags: [], savedAt: new Date().toISOString(), size: 0, ...fields };
}

// looked up in the page: is it chromium's pdf viewer, is there a sign-in form in view, its readable text
const LOOK = `(() => {
  const seen = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && s.opacity !== "0"; };
  return {
    pdf: document.contentType === "application/pdf" || Boolean(document.querySelector('embed[type="application/pdf"], embed[type="application/x-google-chrome-pdf"]') && document.body?.childElementCount === 1),
    signIn: [...document.querySelectorAll('input[type="password"]')].some(seen),
    text: document.body ? document.body.innerText : "",
  };
})()`;

// many websites load a picture only when someone scrolls to it; a snapshot would be without those.
// this asks for all of them and waits a moment (a slow picture doesn't stop the page from being saved)
const PICTURES = `(async () => {
  const late = [...document.images].filter((i) => i.loading === "lazy" && !i.complete).slice(0, 500);
  for (const i of late) i.loading = "eager";
  const end = Date.now() + 10000;
  while (Date.now() < end && late.some((i) => !i.complete)) await new Promise((r) => setTimeout(r, 100));
})()`;

/**
 * save the page shown in a tab: its readable text + an mhtml snapshot made by chromium
 * skipSignIn: leave pages with an open sign-in form out (saving many at once)
 * address: what it was asked for as, when a redirect led somewhere else
 */
/** a page that never answers (a script in an endless loop) must not hold up everything after it */
function within(ms, work) {
  let timer;
  const late = new Promise((_resolve, reject) => (timer = setTimeout(() => reject(new Error("no answer")), ms)));
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

async function savePage(contents, { skipSignIn = false, address = "" } = {}) {
  if (!contents || contents.isDestroyed()) return { ok: false, error: "there's no page to save" };
  if (!/^https?:\/\//i.test(contents.getURL())) return { ok: false, error: "only web pages can be saved" };
  const url = safeAddress(contents.getURL());
  if (/\.pdf$/i.test(new URL(url).pathname)) return savePdf(url, contents.session, contents.getTitle());
  let page = { pdf: false, signIn: false, text: "" };
  try {
    page = (await within(15_000, contents.executeJavaScript(LOOK, false))) ?? page;
  } catch (error) {
    // without a look at it, nobody knows whether it's a sign-in page
    if (skipSignIn || error.message === "no answer") return { ok: false, error: "this page isn't answering" };
  }
  if (page.pdf) return savePdf(url, contents.session, contents.getTitle());
  if (skipSignIn && page.signIn) return { ok: false, error: "this page asks you to sign in, so it was left out" };

  await within(15_000, contents.executeJavaScript(PICTURES, false)).catch(() => {});
  if (contents.isDestroyed()) return { ok: false, error: "the page was closed before it was saved" };

  load();
  // saving the same address again updates that item: same id, tags and trip pack membership
  const same = findSource(url) ?? (address ? findSource(address) : null);
  const existing = items.find((i) => i.kind === "page" && i.sourceUrl === url) ?? (same?.kind === "page" ? same : undefined);
  const item = existing ?? newItem({ kind: "page", fileType: "mhtml", title: contents.getTitle() || url, sourceUrl: url });
  item.file = `${item.id}.mhtml`;
  await fsp.mkdir(dir(), { recursive: true });
  // write next to the old copy first; the old copy is only replaced once the new one is complete
  const part = path.join(dir(), `${item.id}.saving.mhtml`); // chromium needs the .mhtml ending
  try {
    await within(60_000, contents.savePage(part, "MHTML"));
    const { size } = await fsp.stat(part);
    if (!size) throw new Error("empty");
    await fsp.rename(part, filePath(item));
    item.size = size;
  } catch {
    await fsp.rm(part, { force: true });
    return { ok: false, error: existing ? "the page couldn't be saved again; your previous copy is still there" : "chromium couldn't save this page" };
  }
  if (contents.getTitle()) item.title = existing?.renamed ? item.title : contents.getTitle();
  writeText(item, page.text);
  if (existing) item.updatedAt = new Date().toISOString();
  else item.savedAt = new Date().toISOString();
  // any older duplicates of the same address (from earlier versions) are folded into this one
  for (const dup of items.filter((i) => i !== item && i.kind === "page" && i.sourceUrl === url)) {
    removeFiles(dup);
    onReplaced(dup.id, item.id);
  }
  items = [item, ...items.filter((i) => i !== item && !(i.kind === "page" && i.sourceUrl === url))];
  changed(item);
  return { ok: true, item: publicItem(item) };
}

/** download a pdf with the tab's own session (cookies) and keep it */
async function savePdf(url, session, title) {
  load();
  const existing = items.find((i) => i.kind === "pdf" && i.sourceUrl === url);
  const item = existing ?? newItem({ kind: "pdf", fileType: "pdf", title: title || decodeURIComponent(path.basename(new URL(url).pathname)) || url, sourceUrl: url });
  item.file = `${item.id}.pdf`;
  try {
    const response = await (session ?? net).fetch(url);
    if (!response.ok) return { ok: false, error: `the pdf couldn't be downloaded (${response.status})` };
    // never more than the limit in memory, whatever the server says or sends
    const tooBig = { ok: false, error: "this pdf is too big to keep" };
    if (Number(response.headers.get("content-length")) > MAX_IMPORT_BYTES) {
      response.body?.cancel().catch(() => {});
      return tooBig;
    }
    const parts = [];
    let received = 0;
    for await (const part of response.body ?? []) {
      received += part.length;
      if (received > MAX_IMPORT_BYTES) return tooBig; // leaving the loop stops the download
      parts.push(part);
    }
    const bytes = Buffer.concat(parts);
    if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") return { ok: false, error: "this address didn't send a pdf" };
    await fsp.mkdir(dir(), { recursive: true });
    await fsp.writeFile(`${filePath(item)}.new`, bytes);
    await fsp.rename(`${filePath(item)}.new`, filePath(item));
    item.size = bytes.length;
  } catch {
    await fsp.rm(`${filePath(item)}.new`, { force: true });
    return { ok: false, error: existing ? "the pdf couldn't be downloaded again; your previous copy is still there" : "the pdf couldn't be downloaded" };
  }
  if (existing) item.updatedAt = new Date().toISOString();
  for (const dup of items.filter((i) => i !== item && i.kind === "pdf" && i.sourceUrl === url)) {
    removeFiles(dup);
    onReplaced(dup.id, item.id);
  }
  items = [item, ...items.filter((i) => i !== item && !(i.kind === "pdf" && i.sourceUrl === url))];
  await describe(item);
  changed(item);
  return { ok: true, item: publicItem(item) };
}

/** import one file and return the new item (used by trip pack import) */
async function addFile(source, { title, sourceUrl = "", savedAt } = {}) {
  const result = await importFiles([source]);
  const item = result.added[0];
  if (!item) return null;
  const stored = items.find((i) => i.id === item.id);
  if (title) stored.title = String(title).slice(0, 200);
  if (sourceUrl) stored.sourceUrl = sourceUrl;
  if (savedAt) stored.savedAt = savedAt;
  changed(stored);
  return publicItem(stored);
}

/** a saved web page (mhtml) that comes from a trip pack file */
async function addSnapshot(source, { title, sourceUrl = "", savedAt } = {}) {
  load();
  const stat = await fsp.stat(source);
  if (stat.size > MAX_IMPORT_BYTES) return null;
  const raw = await fsp.readFile(source, "latin1");
  if (!/^From:|^MIME-Version:|Content-Type:\s*multipart\/related/im.test(raw.slice(0, 2000))) return null; // not an mhtml snapshot
  const item = newItem({ kind: "page", fileType: "mhtml", title: String(title || sourceUrl || "saved page").slice(0, 200), sourceUrl: String(sourceUrl).slice(0, 2000) });
  if (savedAt && !Number.isNaN(Date.parse(savedAt))) item.savedAt = savedAt;
  item.file = `${item.id}.mhtml`;
  await fsp.mkdir(dir(), { recursive: true });
  await fsp.copyFile(source, `${filePath(item)}.part`);
  await fsp.rename(`${filePath(item)}.part`, filePath(item));
  item.size = stat.size;
  writeText(item, extractMhtmlText(raw));
  items = [item, ...items];
  changed(item);
  return publicItem(item);
}

/** copy files the user picked into the library */
async function importFiles(paths) {
  load();
  const added = [];
  const failed = [];
  for (const source of paths ?? []) {
    const ext = path.extname(source).slice(1).toLowerCase();
    if (!IMPORT_EXTENSIONS.includes(ext)) {
      failed.push({ file: path.basename(source), error: "this kind of file isn't supported" });
      continue;
    }
    try {
      const stat = await fsp.stat(source);
      if (!stat.isFile()) throw new Error("not a file");
      if (stat.size > MAX_IMPORT_BYTES) {
        failed.push({ file: path.basename(source), error: "too big (500 MB max)" });
        continue;
      }
      const item = newItem({ kind: KIND_BY_EXT[ext], fileType: ext, title: path.basename(source, path.extname(source)), sourceUrl: "" });
      item.file = `${item.id}.${ext}`;
      await fsp.mkdir(dir(), { recursive: true });
      await fsp.copyFile(source, `${filePath(item)}.part`);
      await fsp.rename(`${filePath(item)}.part`, filePath(item));
      item.size = stat.size;
      await describe(item);
      items = [item, ...items];
      added.push(item);
      changed(item);
    } catch {
      failed.push({ file: path.basename(source), error: "couldn't be copied" });
    }
  }
  return { added: added.map(publicItem), failed };
}

/** read what we can from a file: text for search, metadata for routes and maps */
// ---------- pdf text, read in the background one file at a time ----------

const pdfQueue = [];
let pdfBusy = false;

/** meta.text: "indexing" | "indexed" | "scanned" | "protected" | "unreadable" */
function queuePdf(item) {
  item.meta = { ...(item.meta ?? {}), text: "indexing" };
  if (!pdfQueue.includes(item.id)) pdfQueue.push(item.id);
  runPdfQueue();
}

async function runPdfQueue() {
  if (pdfBusy) return;
  pdfBusy = true;
  try {
    while (pdfQueue.length > 0) {
      // the item is queued while it's being added to the library: let that finish first
      await new Promise((resolve) => setImmediate(resolve));
      const id = pdfQueue.shift();
      const item = items?.find((i) => i.id === id);
      const file = item && filePath(item);
      if (!file || !fs.existsSync(file)) continue;
      const result = await pdfText.extract(file);
      // removed or replaced while it was being read
      if (!items?.includes(item)) continue;
      item.meta = { ...(item.meta ?? {}), text: result.status, ...(result.pages ? { pages: result.pages } : {}) };
      writeText(item, result.status === "indexed" ? `${item.title}\n${result.text}` : "");
      changed(item);
    }
  } finally {
    pdfBusy = false;
  }
}

/** pdfs saved before text extraction existed are read once */
function backfillPdfs() {
  for (const item of items) {
    if (item.kind === "pdf" && (!item.meta?.text || item.meta.text === "indexing") && isAvailable(item)) queuePdf(item);
  }
}

async function describe(item) {
  const file = filePath(item);
  if (item.kind === "pdf") {
    queuePdf(item);
  } else if (item.kind === "document") {
    const raw = await fsp.readFile(file, "utf8");
    writeText(item, item.fileType === "html" || item.fileType === "htm" ? htmlToText(raw) : raw);
  } else if (item.kind === "route") {
    const info = readGpx(await fsp.readFile(file, "utf8"));
    item.meta = info.points === 0 && info.waypoints.length === 0 ? { ...info, error: "this file has no track, route or waypoints" } : info;
    if (info.name) item.title = info.name;
    writeText(item, [info.name, info.description, ...info.waypoints].join(" "));
  } else if (item.kind === "map" && item.fileType === "pmtiles") {
    const info = await pmtilesFile.info(file);
    // where the map came from (a bundled region, Fjord Atlas) isn't in the file: keep it
    const kept = Object.fromEntries(["regionId", "atlas", "sha256", "license"].filter((k) => item.meta?.[k] !== undefined).map((k) => [k, item.meta[k]]));
    item.meta = { ...kept, ...info };
    writeText(item, [item.title, info.description, info.attribution].join(" "));
  } else if (item.kind === "map") {
    try {
      const info = readMbtiles(file);
      item.meta = { format: "mbtiles", ...info };
      if (info.name) item.title = info.name;
      writeText(item, [info.name, info.description, info.attribution].join(" "));
    } catch {
      item.meta = { format: "mbtiles", error: "not a readable mbtiles file" };
    }
  }
}

/** quote: a passage kept from a page (the note's text has it too, so it's readable everywhere) */
function createNote({ title, body, sourceUrl = "", quote = "", fromItem = null, sample = false }) {
  load();
  fs.mkdirSync(dir(), { recursive: true });
  const source = /^https?:\/\//i.test(sourceUrl) ? safeAddress(sourceUrl).slice(0, 2000) : "";
  const item = newItem({ kind: "note", fileType: "note", title: String(title || "note").slice(0, 200), sourceUrl: source, body: String(body ?? "").slice(0, MAX_TEXT) });
  const meta = { ...(quote ? { quote: String(quote).slice(0, MAX_QUOTE) } : {}), ...(fromItem ? { fromItem: String(fromItem) } : {}), ...(sample ? { sample: true } : {}) };
  if (Object.keys(meta).length) item.meta = meta;
  writeText(item, item.body);
  items = [item, ...items];
  changed(item);
  return publicItem(item);
}

const MAX_QUOTE = 5000;

/** a passage someone marked: kept as a note with where it's from. the same passage twice stays one note */
function createHighlight({ quote, sourceTitle = "", sourceUrl = "", fromItem = null }) {
  const text = String(quote ?? "").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim().slice(0, MAX_QUOTE);
  if (!text) return null;
  const source = safeAddress(String(sourceUrl));
  const known = load().find((i) => i.kind === "note" && i.meta?.quote === text && (fromItem ? i.meta.fromItem === fromItem : i.sourceUrl === source));
  if (known) return publicItem(known);
  const short = text.replace(/\s+/g, " ");
  return createNote({
    title: short.length > 70 ? `${short.slice(0, 68).replace(/\s+\S*$/, "")}…` : short,
    body: [`“${text}”`, "", [sourceTitle, /^https?:/i.test(source) ? source : ""].filter(Boolean).join("\n")].join("\n").trim(),
    sourceUrl: source,
    quote: text,
    fromItem,
  });
}

// ---------- the reading view ----------

/** the html inside a saved page, as text: the reading view takes only words and structure from it */
async function article(id) {
  const item = get(id);
  if (!item || !item.available) return null;
  const file = filePath(item);
  let html = null;
  try {
    if (item.kind === "page") html = await mhtml.readHtml(file);
    else if (item.kind === "document" && /^html?$/.test(item.fileType) && item.size < 8 * 1024 * 1024) html = await fsp.readFile(file, "utf8");
  } catch {}
  return html ? { item, html } : null;
}

async function articleImage(id, address) {
  const item = get(id);
  if (item?.kind !== "page" || !item.available) return null;
  return mhtml.readImage(filePath(item), String(address)).catch(() => null);
}

// ---------- editing ----------

/** fields the app itself keeps about an item (for example which map region it is) */
function setMeta(id, patch) {
  load();
  const item = items.find((i) => i.id === id);
  if (!item) return null;
  item.meta = { ...(item.meta ?? {}), ...patch };
  changed(item);
  return publicItem(item);
}

function update(id, patch) {
  load();
  const item = items.find((i) => i.id === id);
  if (!item) return null;
  if (typeof patch.title === "string" && patch.title.trim()) {
    item.title = patch.title.trim().slice(0, 200);
    item.renamed = true;
  }
  if (Array.isArray(patch.tags)) item.tags = [...new Set(patch.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean))].slice(0, 20);
  if (item.kind === "note" && typeof patch.body === "string") {
    item.body = patch.body.slice(0, MAX_TEXT);
    writeText(item, item.body);
  }
  item.updatedAt = new Date().toISOString();
  changed(item);
  return publicItem(item);
}

function removeFiles(item) {
  closeTiles(item.id);
  const file = filePath(item);
  if (file && item.fileType === "pmtiles") pmtilesFile.close(file);
  if (file) fs.rmSync(file, { force: true });
  fs.rmSync(textPath(item), { force: true });
  if (item.fileType !== "txt") fs.rmSync(oldTextPath(item), { force: true });
}

async function remove(id) {
  load();
  const item = items.find((i) => i.id === id);
  if (!item) return false;
  // windows can't delete a file that is still open
  const file = filePath(item);
  if (file && item.fileType === "pmtiles") await pmtilesFile.close(file);
  removeFiles(item);
  items = items.filter((i) => i.id !== id);
  changed(item, true);
  return true;
}

function clearAll() {
  bySource = null;
  load();
  for (const id of [...tileDbs.keys()]) closeTiles(id);
  fs.rmSync(dir(), { recursive: true, force: true });
  fs.rmSync(legacyDir(), { recursive: true, force: true });
  items = [];
}

/** a file:// url that is one of our library files (only those may be opened in a tab) */
function isLibraryFile(url) {
  if (!/^file:/i.test(String(url))) return false;
  try {
    const file = path.resolve(fileURLToPath(url));
    return path.dirname(file) === path.resolve(dir()) && load().some((i) => filePath(i) === file);
  } catch {
    return false;
  }
}

/** which library item a file:// url belongs to */
function itemForUrl(url) {
  if (!isLibraryFile(url)) return null;
  const file = path.resolve(fileURLToPath(url));
  const item = load().find((i) => filePath(i) === file);
  return item ? publicItem(item) : null;
}

/** documents for the search index */
function indexDocs() {
  return load().map((item) => ({
    id: `library:${item.id}`,
    title: item.title,
    body: [readText(item), (item.tags ?? []).join(" ")].join(" "),
    url: item.sourceUrl ?? "",
    meta: { itemId: item.id, kind: item.kind, fileType: item.fileType, time: Date.parse(item.savedAt) || 0, size: item.size, available: isAvailable(item), source: item.sourceUrl },
  }));
}

module.exports = {
  list,
  get,
  savePage,
  savePdf,
  importFiles,
  createNote,
  createHighlight,
  article,
  articleImage,
  savedCopy,
  pageKey,
  /** what's wrong with this item's file, looked up on disk, or null */
  problem: (id) => {
    const item = load().find((i) => i.id === id);
    return item ? problem(item) : "the file is missing";
  },
  /** how much readable text was saved with it */
  textLength: (id) => {
    const item = load().find((i) => i.id === id);
    return item ? readText(item).length : 0;
  },
  update,
  remove,
  clearAll,
  /** before a restore: let go of open map files */
  closeFiles: async () => {
    pdfQueue.length = 0;
    for (const id of [...tileDbs.keys()]) closeTiles(id);
    await pmtilesFile.closeAll();
  },
  setMeta,
  mbtilesTile,
  isLibraryFile,
  itemForUrl,
  filePath: (id) => {
    const item = load().find((i) => i.id === id);
    return item ? filePath(item) : null;
  },
  indexDocs,
  addFile,
  addSnapshot,
  readTile,
  readGpx,
  readMbtiles,
  IMPORT_EXTENSIONS,
  setOnChange: (fn) => {
    onChange = fn;
  },
  setOnReplaced: (fn) => {
    onReplaced = fn;
  },
};
