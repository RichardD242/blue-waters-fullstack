// Fjord Maps: offline map regions.
//
// - the catalog (maps/catalog.json) lists every region fjord ranger offers. "bundled" regions ship
//   inside the app; "url" regions are downloaded once, on request, over https
// - installing verifies size and sha-256 before the file becomes a library map; a download goes to a
//   temporary file first, so an interrupted, cancelled or corrupted download never shows up as a map
// - the map view reads map files only through readRange: a library map id, a bounded range, nothing else

const { app, net } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const crypto = require("node:crypto");
const { Readable } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const library = require("./library.cjs");
const pmtilesFile = require("./pmtiles-file.cjs");

const MAX_READ = 8 * 1024 * 1024;
const MAX_REGION = 2 * 1024 * 1024 * 1024;

/** where bundled regions are: next to the app when installed, maps/regions/ while developing */
function bundledDir() {
  if (process.env.FJORD_MAPS_DIR) return path.resolve(process.env.FJORD_MAPS_DIR);
  return app.isPackaged ? path.join(process.resourcesPath, "maps") : path.resolve(__dirname, "..", "maps", "regions");
}

function catalogFile() {
  if (process.env.FJORD_MAPS_DIR) return path.join(bundledDir(), "catalog.json");
  return app.isPackaged ? path.join(process.resourcesPath, "maps", "catalog.json") : path.resolve(__dirname, "..", "maps", "catalog.json");
}

const validRegion = (r) =>
  r &&
  /^[a-z0-9-]{1,40}$/.test(r.id) &&
  typeof r.name === "string" &&
  /^[a-z0-9-]+\.pmtiles$/.test(r.file) &&
  (r.source === "bundled" || (r.source === "url" && /^https:\/\//.test(r.url ?? ""))) &&
  Number.isSafeInteger(r.size) &&
  r.size > 0 &&
  r.size <= MAX_REGION &&
  /^[0-9a-f]{64}$/.test(r.sha256) &&
  Array.isArray(r.bounds) &&
  r.bounds.length === 4;

let catalogCache = null;
function catalog() {
  if (catalogCache) return catalogCache;
  try {
    const data = JSON.parse(fs.readFileSync(catalogFile(), "utf8"));
    catalogCache = (Array.isArray(data.regions) ? data.regions : []).filter(validRegion);
  } catch {
    catalogCache = [];
  }
  return catalogCache;
}

// ---------- state for the map page ----------

const downloads = new Map(); // region id -> { state, received, total, error, controller }
let push = () => {};

function installedItem(regionId) {
  return library.list().find((i) => i.kind === "map" && i.meta?.regionId === regionId && i.available) ?? null;
}

/** every catalog region with what is true right now: installed, downloading, failed */
function regions() {
  return catalog().map((r) => {
    const item = installedItem(r.id);
    const dl = downloads.get(r.id);
    return {
      id: r.id,
      name: r.name,
      source: r.source,
      size: r.size,
      bounds: r.bounds,
      minzoom: r.minzoom,
      maxzoom: r.maxzoom,
      dataDate: r.dataDate ?? "",
      attribution: r.attribution ?? "",
      license: r.license ?? "",
      itemId: item?.id ?? null,
      status: item ? "installed" : dl?.state ?? "available", // available | downloading | installing | failed | cancelled | installed
      received: dl?.received ?? 0,
      error: dl?.error ?? "",
    };
  });
}

const sha256File = (file) =>
  new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    fs.createReadStream(file)
      .on("data", (d) => hash.update(d))
      .on("error", reject)
      .on("end", () => resolve(hash.digest("hex")));
  });

/** checks a region file against its catalog entry, then adds it to the library */
async function addVerified(region, file) {
  const st = await fsp.stat(file);
  if (st.size !== region.size) throw new Error("the map file has the wrong size");
  if ((await sha256File(file)) !== region.sha256) throw new Error("the map file is damaged (checksum mismatch)");
  if (!pmtilesFile.isPmtiles(file)) throw new Error("the map file isn't a pmtiles map");
  const item = await library.addFile(file, { title: region.name });
  if (!item) throw new Error("the map couldn't be added to the library");
  const info = library.get(item.id)?.meta ?? {};
  if (info.error) {
    await library.remove(item.id);
    throw new Error(info.error);
  }
  return library.setMeta(item.id, { regionId: region.id, sha256: region.sha256, dataDate: region.dataDate || info.dataDate, license: region.license ?? "" });
}

async function freeSpace(dir) {
  try {
    const s = await fsp.statfs(dir);
    return s.bavail * s.bsize;
  } catch {
    return Infinity;
  }
}

/** install a catalog region: copy the bundled file, or download it once */
async function install(regionId) {
  const region = catalog().find((r) => r.id === regionId);
  if (!region) return { ok: false, error: "this map region isn't offered" };
  const existing = installedItem(region.id);
  if (existing) return { ok: true, item: existing };
  if (downloads.get(region.id)?.state === "downloading" || downloads.get(region.id)?.state === "installing") return { ok: false, error: "already in progress" };

  const libraryDir = path.join(app.getPath("userData"), "library");
  await fsp.mkdir(libraryDir, { recursive: true });
  if ((await freeSpace(libraryDir)) < region.size * 1.1 + 50 * 1024 * 1024) {
    downloads.set(region.id, { state: "failed", received: 0, error: "there isn't enough free disk space for this map" });
    push();
    return { ok: false, error: "there isn't enough free disk space for this map" };
  }

  if (region.source === "bundled") {
    const file = path.join(bundledDir(), region.file);
    downloads.set(region.id, { state: "installing", received: 0 });
    push();
    try {
      const item = await addVerified(region, file);
      downloads.delete(region.id);
      push();
      return { ok: true, item };
    } catch (error) {
      downloads.set(region.id, { state: "failed", received: 0, error: error.message || "the map couldn't be added" });
      push();
      return { ok: false, error: error.message };
    }
  }
  return download(region, libraryDir);
}

async function download(region, dir) {
  const temp = path.join(dir, `.download-${region.id}-${Date.now()}.part.pmtiles`);
  const controller = new AbortController();
  const state = { state: "downloading", received: 0, total: region.size, controller };
  downloads.set(region.id, state);
  push();
  let lastPush = 0;
  try {
    const res = await net.fetch(region.url, { signal: controller.signal, cache: "no-store" });
    if (!res.ok || !res.body) throw new Error(`the server answered ${res.status}`);
    // through a pipeline: a write error (a full disk) ends the download instead of crashing the app
    await pipeline(
      Readable.fromWeb(res.body),
      async function* count(source) {
        for await (const value of source) {
          state.received += value.length;
          if (state.received > region.size) throw new Error("the download is larger than expected");
          if (Date.now() - lastPush > 250) {
            lastPush = Date.now();
            push();
          }
          yield value;
        }
      },
      fs.createWriteStream(temp),
      { signal: controller.signal },
    );
    state.state = "installing";
    push();
    const item = await addVerified(region, temp);
    downloads.delete(region.id);
    push();
    return { ok: true, item };
  } catch (error) {
    const cancelled = controller.signal.aborted;
    downloads.set(region.id, {
      state: cancelled ? "cancelled" : "failed",
      received: state.received,
      error: cancelled ? "" : error.code === "ENOSPC" ? "there isn't enough free disk space for this map" : /fetch|network|ERR_/i.test(error.message) ? "the download was interrupted. check the connection and try again" : error.message,
    });
    push();
    return { ok: false, error: cancelled ? "cancelled" : error.message };
  } finally {
    await fsp.rm(temp, { force: true }).catch(() => {});
  }
}

function cancel(regionId) {
  downloads.get(regionId)?.controller?.abort();
}

/** forget a failed or cancelled attempt, so the region shows as available again */
function dismiss(regionId) {
  const d = downloads.get(regionId);
  if (d && d.state !== "downloading" && d.state !== "installing") downloads.delete(regionId);
  push();
}

// ---------- the map view's read bridge ----------

/** a byte range of a library map file; only pmtiles maps, only bounded ranges */
async function readRange(itemId, offset, length) {
  const item = library.get(String(itemId));
  if (!item || item.kind !== "map" || item.fileType !== "pmtiles" || !item.available) throw new Error("not a map");
  const start = Number(offset);
  const count = Number(length);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(count) || start < 0 || count <= 0 || count > MAX_READ || start >= item.size) {
    throw new Error("bad range");
  }
  return pmtilesFile.readRange(library.filePath(item.id), start, Math.min(count, item.size - start));
}

module.exports = { catalog, regions, install, cancel, dismiss, readRange, onChange: (fn) => (push = fn) };
