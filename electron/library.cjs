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

const VERSION = 1;
const MAX_IMPORT_BYTES = 500 * 1024 * 1024;
const MAX_TEXT = 200_000;

const KIND_BY_EXT = {
  mhtml: "page",
  pdf: "pdf",
  txt: "document",
  md: "document",
  html: "document",
  htm: "document",
  gpx: "route",
  mbtiles: "map",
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
let onChange = () => {};
let onReplaced = () => {}; // (oldId, newId): an older duplicate was folded into an existing item

// ---------- storage ----------

function writeIndex() {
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
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.part`, data);
  fs.renameSync(`${file}.part`, file);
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
function readGpx(text) {
  const tag = (name) => text.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"))?.[1]?.trim() ?? "";
  const points = [...text.matchAll(/<(?:trkpt|rtept)\b[^>]*lat="([-\d.]+)"[^>]*lon="([-\d.]+)"/gi)].map((m) => [Number(m[1]), Number(m[2])]);
  const pointsLonFirst = [...text.matchAll(/<(?:trkpt|rtept)\b[^>]*lon="([-\d.]+)"[^>]*lat="([-\d.]+)"/gi)].map((m) => [Number(m[2]), Number(m[1])]);
  const all = points.length ? points : pointsLonFirst;
  const waypoints = [...text.matchAll(/<wpt\b[\s\S]*?<name>([\s\S]*?)<\/name>/gi)].map((m) => m[1].trim());
  let km = 0;
  for (let i = 1; i < all.length; i++) km += haversine(all[i - 1], all[i]);
  const lats = all.map((p) => p[0]);
  const lons = all.map((p) => p[1]);
  return {
    name: htmlToText(tag("name")),
    description: htmlToText(tag("desc")),
    waypoints,
    points: all.length,
    km: Math.round(km * 10) / 10,
    bounds: all.length ? [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)] : null,
  };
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
    const meta = Object.fromEntries(db.prepare("SELECT name, value FROM metadata").all().map((r) => [r.name, r.value]));
    return {
      name: meta.name ?? "",
      description: meta.description ?? "",
      attribution: meta.attribution ?? "",
      format: meta.format ?? "",
      bounds: meta.bounds ? meta.bounds.split(",").map(Number) : null,
      minzoom: Number(meta.minzoom ?? 0),
      maxzoom: Number(meta.maxzoom ?? 0),
    };
  } finally {
    db.close();
  }
}

/** one tile of an mbtiles map (z/x/y in the usual "xyz" scheme; mbtiles stores tms rows) */
const tileDbs = new Map();
function readTile(id, z, x, y) {
  const item = load().find((i) => i.id === id && i.kind === "map");
  if (!item) return null;
  let db = tileDbs.get(id);
  if (!db) {
    const { DatabaseSync } = require("node:sqlite");
    db = new DatabaseSync(filePath(item), { readOnly: true });
    tileDbs.set(id, db);
  }
  const row = db.prepare("SELECT tile_data FROM tiles WHERE zoom_level = ? AND tile_column = ? AND tile_row = ?").get(z, x, (1 << z) - 1 - y);
  return row ? Buffer.from(row.tile_data) : null;
}

function closeTiles(id) {
  tileDbs.get(id)?.close();
  tileDbs.delete(id);
}

// ---------- adding things ----------

function newItem(fields) {
  return { id: randomUUID(), tags: [], savedAt: new Date().toISOString(), size: 0, ...fields };
}

/** save the page shown in a tab: its readable text + an mhtml snapshot made by chromium */
async function savePage(contents) {
  if (!contents || contents.isDestroyed()) return { ok: false, error: "there's no page to save" };
  const url = contents.getURL();
  if (!/^https?:\/\//i.test(url)) return { ok: false, error: "only web pages can be saved" };
  if (/\.pdf($|[?#])/i.test(new URL(url).pathname)) return savePdf(url, contents.session, contents.getTitle());

  load();
  // saving the same address again updates that item: same id, tags and trip pack membership
  const existing = items.find((i) => i.kind === "page" && i.sourceUrl === url);
  const item = existing ?? newItem({ kind: "page", fileType: "mhtml", title: contents.getTitle() || url, sourceUrl: url });
  item.file = `${item.id}.mhtml`;
  await fsp.mkdir(dir(), { recursive: true });
  let text = "";
  try {
    text = await contents.executeJavaScript("document.body ? document.body.innerText : ''", false);
  } catch {}
  // write next to the old copy first; the old copy is only replaced once the new one is complete
  const part = path.join(dir(), `${item.id}.saving.mhtml`); // chromium needs the .mhtml ending
  try {
    await contents.savePage(part, "MHTML");
    const { size } = await fsp.stat(part);
    if (!size) throw new Error("empty");
    await fsp.rename(part, filePath(item));
    item.size = size;
  } catch {
    await fsp.rm(part, { force: true });
    return { ok: false, error: existing ? "the page couldn't be saved again; your previous copy is still there" : "chromium couldn't save this page" };
  }
  if (contents.getTitle()) item.title = existing?.renamed ? item.title : contents.getTitle();
  writeText(item, text);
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
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > MAX_IMPORT_BYTES) return { ok: false, error: "this pdf is too big to keep" };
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
async function describe(item) {
  const file = filePath(item);
  if (item.kind === "document") {
    const raw = await fsp.readFile(file, "utf8");
    writeText(item, item.fileType === "html" || item.fileType === "htm" ? htmlToText(raw) : raw);
  } else if (item.kind === "route") {
    const info = readGpx(await fsp.readFile(file, "utf8"));
    item.meta = info;
    if (info.name) item.title = info.name;
    writeText(item, [info.name, info.description, ...info.waypoints].join(" "));
  } else if (item.kind === "map") {
    try {
      const info = readMbtiles(file);
      item.meta = info;
      if (info.name) item.title = info.name;
      writeText(item, [info.name, info.description, info.attribution].join(" "));
    } catch {
      item.meta = { error: "not a readable mbtiles file" };
    }
  }
}

function createNote({ title, body }) {
  load();
  fs.mkdirSync(dir(), { recursive: true });
  const item = newItem({ kind: "note", fileType: "note", title: String(title || "note").slice(0, 200), sourceUrl: "", body: String(body ?? "").slice(0, MAX_TEXT) });
  writeText(item, item.body);
  items = [item, ...items];
  changed(item);
  return publicItem(item);
}

// ---------- editing ----------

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
  if (file) fs.rmSync(file, { force: true });
  fs.rmSync(textPath(item), { force: true });
  if (item.fileType !== "txt") fs.rmSync(oldTextPath(item), { force: true });
}

function remove(id) {
  load();
  const item = items.find((i) => i.id === id);
  if (!item) return false;
  removeFiles(item);
  items = items.filter((i) => i.id !== id);
  changed(item, true);
  return true;
}

function clearAll() {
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
  update,
  remove,
  clearAll,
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
