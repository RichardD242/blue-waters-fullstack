// Reads local PMTiles map files (https://github.com/protomaps/PMTiles) in byte ranges, never whole.
// Used by the library (what a map file contains), map coverage checks and the map view's
// bounded read bridge. Open file handles close themselves when idle, so Windows never keeps a map
// file locked for deleting, restoring or exporting.

const fs = require("node:fs");
const fsp = require("node:fs/promises");
const { PMTiles } = require("pmtiles");

const IDLE_MS = 20_000;
const TILE_TYPES = { 1: "mvt", 2: "png", 3: "jpg", 4: "webp", 5: "avif" };

class LocalSource {
  constructor(file) {
    this.file = file;
    this.handle = null;
    this.opening = null;
    this.timer = null;
  }

  getKey() {
    return this.file;
  }

  async open() {
    if (!this.handle) {
      this.opening ??= fsp.open(this.file, "r");
      try {
        this.handle = await this.opening;
      } finally {
        this.opening = null;
      }
    }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.close(), IDLE_MS);
    this.timer.unref?.();
    return this.handle;
  }

  async read(offset, length) {
    const handle = await this.open();
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, offset);
    return buffer.subarray(0, bytesRead);
  }

  async getBytes(offset, length) {
    const data = await this.read(offset, length);
    return { data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) };
  }

  async close() {
    clearTimeout(this.timer);
    const handle = this.handle;
    this.handle = null;
    await handle?.close().catch(() => {});
  }
}

/** one reader per file, replaced when the file changes */
const archives = new Map();

function archive(file) {
  const st = fs.statSync(file);
  let entry = archives.get(file);
  if (!entry || entry.mtimeMs !== st.mtimeMs || entry.size !== st.size) {
    entry?.source.close();
    const source = new LocalSource(file);
    entry = { mtimeMs: st.mtimeMs, size: st.size, source, pm: new PMTiles(source) };
    archives.set(file, entry);
  }
  return entry;
}

/** the first bytes say whether this is a pmtiles v3 archive at all */
function isPmtiles(file) {
  try {
    const fd = fs.openSync(file, "r");
    try {
      const head = Buffer.alloc(8);
      fs.readSync(fd, head, 0, 8, 0);
      return head.subarray(0, 7).toString("latin1") === "PMTiles" && head[7] === 3;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return false;
  }
}

const plainText = (html) =>
  String(html ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/&copy;/g, "©")
    .replace(/&amp;/g, "&")
    .trim();

/**
 * what a pmtiles file holds: tile type, area, zoom levels, credits, data date.
 * error is set when fjord ranger can't draw it (said plainly instead of pretending)
 */
async function info(file) {
  if (!isPmtiles(file)) return { format: "pmtiles", error: "this isn't a readable pmtiles map file" };
  const { pm, size } = archive(file);
  let header;
  let meta = {};
  try {
    header = await pm.getHeader();
    meta = (await pm.getMetadata().catch(() => ({}))) ?? {};
  } catch {
    return { format: "pmtiles", error: "this map file is damaged and can't be read" };
  }
  // every part the header points to must really be in the file (a cut-off copy has a valid header)
  const ends = [
    header.rootDirectoryOffset + header.rootDirectoryLength,
    header.jsonMetadataOffset + header.jsonMetadataLength,
    header.leafDirectoryOffset + (header.leafDirectoryLength ?? 0),
    header.tileDataOffset + (header.tileDataLength ?? 0),
  ].map(Number);
  if (ends.some((end) => !Number.isFinite(end) || end > size)) {
    return { format: "pmtiles", error: "this map file is incomplete; it may have been cut off while copying or downloading" };
  }
  const tileType = TILE_TYPES[header.tileType] ?? "unknown";
  const layers = Array.isArray(meta.vector_layers) ? meta.vector_layers.map((l) => String(l.id)) : [];
  const attributionText = plainText(meta.attribution);
  const result = {
    format: "pmtiles",
    tileType,
    bounds: [header.minLon, header.minLat, header.maxLon, header.maxLat].map((v) => Math.round(v * 1e6) / 1e6),
    minzoom: header.minZoom,
    maxzoom: header.maxZoom,
    tiles: Number(header.numAddressedTiles) || 0,
    clustered: Boolean(header.clustered),
    name: String(meta.name ?? ""),
    description: String(meta.description ?? ""),
    // osm data needs this exact credit (odbl)
    attribution: /openstreetmap/i.test(attributionText) ? "© OpenStreetMap contributors" : attributionText,
    dataDate: String(meta["planetiler:osm:osmosisreplicationtime"] ?? "").slice(0, 10),
    basemapVersion: String(meta.version ?? ""),
    size,
  };
  if (tileType === "mvt") {
    const protomaps = ["earth", "water", "roads"].every((id) => layers.includes(id));
    if (!protomaps) result.error = "this vector map uses a layout fjord ranger can't draw yet; it needs a protomaps basemap";
    else if (result.basemapVersion && !/^4\./.test(result.basemapVersion)) {
      result.error = `this map was made for protomaps basemap ${result.basemapVersion}; fjord ranger draws version 4 maps`;
    } else result.schema = "protomaps-v4";
  } else if (tileType === "webp") {
    result.error = "webp picture maps aren't supported yet; picture maps need png or jpg tiles";
  } else if (!["png", "jpg"].includes(tileType)) {
    result.error = `${tileType} map tiles aren't supported; picture maps need png or jpg tiles`;
  }
  if (!(result.maxzoom >= result.minzoom) || result.bounds.some((v) => !Number.isFinite(v))) result.error ??= "this map file has no valid area";
  return result;
}

/** the tile at z/x/y: { bytes } (decompressed), { missing: true } or { damaged: true } */
async function getTile(file, z, x, y) {
  try {
    const tile = await archive(file).pm.getZxy(z, x, y);
    if (!tile?.data) return { missing: true };
    return { bytes: Buffer.from(tile.data) };
  } catch {
    return { damaged: true }; // unreadable directory or tile data that doesn't decompress
  }
}

/** bytes for the map view (bounded by the caller) */
async function readRange(file, offset, length) {
  return archive(file).source.read(offset, length);
}

async function close(file) {
  const entry = archives.get(file);
  archives.delete(file);
  await entry?.source.close();
}

async function closeAll() {
  await Promise.all([...archives.keys()].map(close));
}

module.exports = { info, getTile, readRange, close, closeAll, isPmtiles };
