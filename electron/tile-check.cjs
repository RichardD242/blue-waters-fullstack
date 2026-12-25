// Is a map tile really usable? Used by the coverage check, so a damaged map never counts as offline.
// - picture tiles (png, jpg, webp): the file structure is checked completely. png: every chunk's
//   checksum and the full image data (inflated and size-checked). jpg: the marker structure from
//   start to end-of-image. webp: the container and its image chunk. png and jpg are then also
//   decoded by Chromium's image decoder when running inside Electron
// - vector tiles (mvt): the protobuf is walked completely; a protomaps tile must hold land or water
//   (every place on earth is one of them), so a tile without them is "empty", not usable
// Tiles are small (a few kB to a few hundred kB); one tile is checked at a time.
//
// result: "ok" | "empty" | "damaged"

const zlib = require("node:zlib");

let nativeImage = null;
try {
  const electron = require("electron");
  if (electron && typeof electron === "object") nativeImage = electron.nativeImage ?? null;
} catch {
  // plain node (tests): structure checks only
}

const MAX_SIDE = 4096;

// ---------- png ----------

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const ADAM7 = [
  [0, 0, 8, 8],
  [4, 0, 8, 8],
  [0, 4, 4, 8],
  [2, 0, 4, 4],
  [0, 2, 2, 4],
  [1, 0, 2, 2],
  [0, 1, 1, 2],
];

function pngOk(buf) {
  if (buf.length < 8 + 25 + 12 || !buf.subarray(0, 8).equals(PNG_SIG)) return false;
  let off = 8;
  let ihdr = null;
  let palette = false;
  let ended = false;
  const idat = [];
  while (off + 12 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("latin1", off + 4, off + 8);
    if (off + 12 + len > buf.length) return false;
    if (zlib.crc32(buf.subarray(off + 4, off + 8 + len)) !== buf.readUInt32BE(off + 8 + len)) return false;
    const data = buf.subarray(off + 8, off + 8 + len);
    if (!ihdr && type !== "IHDR") return false;
    if (type === "IHDR") {
      if (len !== 13) return false;
      ihdr = { w: data.readUInt32BE(0), h: data.readUInt32BE(4), depth: data[8], color: data[9], interlace: data[12] };
    } else if (type === "PLTE") palette = true;
    else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") {
      ended = true;
      break;
    }
    off += 12 + len;
  }
  if (!ended || !ihdr || idat.length === 0) return false;
  const { w, h, depth, color, interlace } = ihdr;
  const channels = CHANNELS[color];
  if (!channels || !(w > 0 && h > 0 && w <= MAX_SIDE && h <= MAX_SIDE) || ![1, 2, 4, 8, 16].includes(depth) || interlace > 1) return false;
  if (color === 3 && !palette) return false;
  const bpp = channels * depth;
  const rowBytes = (width) => Math.ceil((width * bpp) / 8);
  // the decompressed data must be exactly the rows the header promises, each with a valid filter byte
  const passes = interlace
    ? ADAM7.map(([x0, y0, dx, dy]) => [Math.ceil((w - x0) / dx), Math.ceil((h - y0) / dy)]).filter(([pw, ph]) => pw > 0 && ph > 0)
    : [[w, h]];
  const expected = passes.reduce((sum, [pw, ph]) => sum + ph * (rowBytes(pw) + 1), 0);
  let raw;
  try {
    raw = zlib.inflateSync(Buffer.concat(idat), { maxOutputLength: expected + 1 });
  } catch {
    return false;
  }
  if (raw.length !== expected) return false;
  let pos = 0;
  for (const [pw, ph] of passes) {
    for (let y = 0; y < ph; y++) {
      if (raw[pos] > 4) return false;
      pos += rowBytes(pw) + 1;
    }
  }
  return true;
}

// ---------- jpg ----------

function jpgOk(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return false;
  let off = 2;
  let frame = false;
  let tables = false;
  while (off + 4 <= buf.length) {
    if (buf[off] !== 0xff) return false;
    let marker = buf[off + 1];
    while (marker === 0xff && off + 2 < buf.length) marker = buf[++off + 1]; // fill bytes
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      off += 2;
      continue;
    }
    if (marker === 0xd9 || marker === 0xd8 || marker === 0x00) return false; // end or start before any image data
    const len = buf.readUInt16BE(off + 2);
    if (len < 2 || off + 2 + len > buf.length) return false;
    if (marker === 0xdb) tables = true;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (len < 8) return false;
      const h = buf.readUInt16BE(off + 5);
      const w = buf.readUInt16BE(off + 7);
      if (!(w > 0 && h > 0 && w <= MAX_SIDE && h <= MAX_SIDE)) return false;
      frame = true;
    }
    if (marker === 0xda) {
      if (!frame || !tables) return false;
      // compressed data follows; a complete image ends with end-of-image (some tools pad with zeros)
      let end = buf.length;
      while (end > off && buf[end - 1] === 0x00) end--;
      return end - off > 2 + len + 2 && buf[end - 2] === 0xff && buf[end - 1] === 0xd9;
    }
    off += 2 + len;
  }
  return false;
}

// ---------- webp ----------

function webpOk(buf) {
  if (buf.length < 20 || buf.toString("latin1", 0, 4) !== "RIFF" || buf.toString("latin1", 8, 12) !== "WEBP") return false;
  const riff = buf.readUInt32LE(4);
  if (riff + 8 > buf.length || riff < 12) return false;
  const end = riff + 8;
  let off = 12;
  let image = false;
  while (off + 8 <= end) {
    const type = buf.toString("latin1", off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    const body = off + 8;
    if (body + size > end) return false;
    if (type === "VP8 ") {
      if (size < 10 || buf[body + 3] !== 0x9d || buf[body + 4] !== 0x01 || buf[body + 5] !== 0x2a) return false;
      if (!((buf.readUInt16LE(body + 6) & 0x3fff) > 0 && (buf.readUInt16LE(body + 8) & 0x3fff) > 0)) return false;
      image = true;
    } else if (type === "VP8L") {
      if (size < 5 || buf[body] !== 0x2f) return false;
      image = true;
    }
    off = body + size + (size & 1);
  }
  return image;
}

/** a picture tile: "ok" or "damaged" (an empty or unknown blob is damaged too) */
function picture(bytes) {
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes ?? []);
  let ok = false;
  let decodable = false;
  if (buf[0] === 0x89) {
    ok = pngOk(buf);
    decodable = true;
  } else if (buf[0] === 0xff) {
    ok = jpgOk(buf);
    decodable = true;
  } else if (buf.toString("latin1", 0, 4) === "RIFF") ok = webpOk(buf);
  if (ok && decodable && nativeImage) {
    try {
      const image = nativeImage.createFromBuffer(buf);
      const { width, height } = image.getSize();
      ok = !image.isEmpty() && width > 0 && height > 0;
    } catch {
      ok = false;
    }
  }
  return ok ? "ok" : "damaged";
}

// ---------- vector (mapbox vector tile protobuf) ----------

function varint(buf, pos, end) {
  let value = 0;
  let shift = 0;
  for (let i = 0; i < 10; i++) {
    if (pos >= end) throw new Error("cut off");
    const b = buf[pos++];
    if (shift < 49) value += (b & 0x7f) * 2 ** shift;
    shift += 7;
    if (b < 0x80) return [value, pos];
  }
  throw new Error("bad varint");
}

/** walks every field of a message; onField(field, wireType, start, end) for length-delimited ones */
function walk(buf, start, end, onField) {
  let pos = start;
  while (pos < end) {
    let key;
    [key, pos] = varint(buf, pos, end);
    const field = Math.floor(key / 8);
    const wire = key & 7;
    if (field === 0) throw new Error("bad field");
    if (wire === 0) [, pos] = varint(buf, pos, end);
    else if (wire === 1) pos += 8;
    else if (wire === 5) pos += 4;
    else if (wire === 2) {
      let len;
      [len, pos] = varint(buf, pos, end);
      if (pos + len > end) throw new Error("cut off");
      onField?.(field, pos, pos + len);
      pos += len;
    } else throw new Error("bad wire type");
  }
  if (pos !== end) throw new Error("cut off");
}

function packed(buf, start, end) {
  let pos = start;
  let n = 0;
  while (pos < end) {
    [, pos] = varint(buf, pos, end);
    n++;
  }
  return n;
}

/** a vector tile: "ok" (has land or water), "empty" (valid, nothing to draw) or "damaged" */
function vector(bytes) {
  let buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes ?? []);
  try {
    if (buf[0] === 0x1f && buf[1] === 0x8b) buf = zlib.gunzipSync(buf, { maxOutputLength: 64 * 1024 * 1024 });
    const layers = new Map(); // name -> features
    walk(buf, 0, buf.length, (field, s, e) => {
      if (field !== 3) return;
      let name = null;
      let features = 0;
      walk(buf, s, e, (lf, ls, le) => {
        if (lf === 1) name = buf.toString("utf8", ls, le);
        else if (lf === 2) {
          let geometry = 0;
          walk(buf, ls, le, (ff, fs, fe) => {
            if (ff === 4) geometry += packed(buf, fs, fe);
            else if (ff === 2) packed(buf, fs, fe);
          });
          if (geometry > 0) features++;
        }
      });
      if (name === null) throw new Error("layer without name");
      layers.set(name, (layers.get(name) ?? 0) + features);
    });
    return (layers.get("earth") ?? 0) + (layers.get("water") ?? 0) > 0 ? "ok" : "empty";
  } catch {
    return "damaged";
  }
}

module.exports = { picture, vector, pngOk, jpgOk, webpOk };
