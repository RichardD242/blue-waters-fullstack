// Reads the parts of a saved web page (an .mhtml snapshot made by chromium): its main html, for the
// reading view, and single pictures out of it. Nothing is loaded from the internet and nothing in
// the page is ever run.

const fsp = require("node:fs/promises");

const MAX_HTML = 8 * 1024 * 1024;
const MAX_IMAGE = 8 * 1024 * 1024;
const IMAGE_TYPE = /^image\/(png|jpe?g|gif|webp|avif|bmp)$/i;

const boundaryOf = (head) => head.match(/boundary="?([^"\r\n;]+)"?/i)?.[1] ?? null;

/** the parts as positions in the raw text (latin1, one character per byte): [{ type, location, encoding, from, to }] */
function parts(raw) {
  const boundary = boundaryOf(raw.slice(0, 4000));
  if (!boundary) return [];
  const mark = `--${boundary}`;
  const out = [];
  let at = raw.indexOf(`\n${mark}`);
  while (at >= 0) {
    const start = at + 1 + mark.length;
    if (raw.startsWith("--", start)) break; // the closing mark
    const next = raw.indexOf(`\n${mark}`, start);
    const blank = /\r?\n\r?\n/g;
    blank.lastIndex = start;
    const gap = blank.exec(raw);
    if (gap && (next < 0 || gap.index < next)) {
      const headers = raw.slice(start, gap.index).replace(/\r?\n[ \t]+/g, " ");
      const header = (name) => headers.match(new RegExp(`^${name}:\\s*(.+?)\\s*$`, "im"))?.[1] ?? "";
      out.push({
        type: header("Content-Type").split(";")[0].trim().toLowerCase(),
        location: header("Content-Location"),
        cid: header("Content-ID").replace(/^<|>$/g, ""),
        encoding: header("Content-Transfer-Encoding").toLowerCase(),
        from: gap.index + gap[0].length,
        to: next < 0 ? raw.length : next,
      });
    }
    at = next;
  }
  return out;
}

function bytesOf(raw, part) {
  const body = raw.slice(part.from, part.to);
  if (part.encoding === "base64") return Buffer.from(body.replace(/\s+/g, ""), "base64");
  if (part.encoding === "quoted-printable") {
    return Buffer.from(
      body.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/gi, (_m, hex) => String.fromCharCode(Number.parseInt(hex, 16))),
      "latin1",
    );
  }
  return Buffer.from(body, "latin1");
}

function decode(bytes) {
  const charset = bytes.subarray(0, 4096).toString("latin1").match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ?? "utf-8";
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return bytes.toString("utf8");
  }
}

/** the main html of a snapshot, or null when there's none (or it's far too big to read as an article) */
async function readHtml(file) {
  const raw = await fsp.readFile(file, "latin1");
  const main = parts(raw).find((p) => p.type === "text/html");
  if (!main || main.to - main.from > MAX_HTML * 1.5) return null;
  return decode(bytesOf(raw, main));
}

/** one picture out of a snapshot by its address in the page: { type, bytes } or null */
async function readImage(file, address) {
  const raw = await fsp.readFile(file, "latin1");
  const cid = /^cid:/i.test(address) ? address.slice(4) : null;
  const part = parts(raw).find((p) => IMAGE_TYPE.test(p.type) && (cid ? p.cid === cid : p.location === address));
  if (!part || part.to - part.from > MAX_IMAGE * 1.4) return null;
  return { type: part.type, bytes: bytesOf(raw, part) };
}

module.exports = { parts, boundaryOf, readHtml, readImage };
