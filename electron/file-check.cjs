// Is a saved file really whole? Looks at the file on disk, not at what the library says about it:
// its size against the size it was saved with, how it starts, and for saved pages how it ends.
// (Maps are checked tile by tile in coverage.cjs, routes by reading their points.)
// The answer is remembered until the file changes, so a pack with many files stays quick to open.

const fs = require("node:fs");
const { boundaryOf } = require("./mhtml.cjs");

const cache = new Map(); // file -> { stamp, problem }

function read(file, size, from, length) {
  const fd = fs.openSync(file, "r");
  try {
    const buffer = Buffer.alloc(Math.min(length, size));
    fs.readSync(fd, buffer, 0, buffer.length, Math.max(0, from));
    return buffer.toString("latin1");
  } finally {
    fs.closeSync(fd);
  }
}

const PICTURE = { png: /^\x89PNG/, jpg: /^\xff\xd8\xff/, jpeg: /^\xff\xd8\xff/, webp: /^RIFF[\s\S]{4}WEBP/ };

function look(file, item, size) {
  if (size === 0) return "the file is empty";
  if (item.size > 0 && size !== item.size) return size < item.size ? "part of the file is missing" : "the file was changed outside fjord ranger";
  if (item.kind === "page") {
    const head = read(file, size, 0, 4000);
    if (!/multipart\/related|MIME-Version/i.test(head)) return "the saved page is damaged";
    const boundary = boundaryOf(head);
    if (boundary && !read(file, size, size - 400, 400).includes(`--${boundary}--`)) return "the saved page is cut off";
  } else if (item.kind === "pdf") {
    if (!read(file, size, 0, 1024).includes("%PDF-")) return "this pdf is damaged";
  } else if (item.kind === "image") {
    if (PICTURE[item.fileType] && !PICTURE[item.fileType].test(read(file, size, 0, 16))) return "this image is damaged";
  }
  return null;
}

/** what's wrong with a library file, in a few words, or null when it's fine */
function problem(file, item) {
  let stamp;
  try {
    const st = fs.statSync(file);
    stamp = `${st.size}:${st.mtimeMs}:${item.size}`;
    const known = cache.get(file);
    if (known?.stamp === stamp) return known.problem;
    const found = look(file, item, st.size);
    if (cache.size > 2000) cache.clear();
    cache.set(file, { stamp, problem: found });
    return found;
  } catch (error) {
    return error.code === "ENOENT" ? "the file is missing" : "the file can't be opened";
  }
}

module.exports = { problem };
