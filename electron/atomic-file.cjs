// The one way Fjord Ranger writes its own data files: into a temporary file next to the real one,
// then renamed over it, so a crash or a full disk never leaves a half-written file in its place.
//   durable: flushed to the disk before the rename (app state, library index, packs, settings),
//            so a power cut can't leave an empty file behind. frequent small files skip it.
// on windows a virus scanner, the search indexer or a backup tool can hold a file for a moment:
// the rename is tried again a few times instead of failing (or showing an error) straight away.

const fs = require("node:fs");
const path = require("node:path");

const RETRYABLE = new Set(["EPERM", "EACCES", "EBUSY"]);
const ATTEMPTS = 8;
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function writeFileAtomic(file, data, { durable = false, suffix = ".tmp" } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}${suffix}`;
  const fd = fs.openSync(temp, "w");
  try {
    fs.writeFileSync(fd, data);
    if (durable) fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  for (let attempt = 1; ; attempt++) {
    try {
      fs.renameSync(temp, file);
      return;
    } catch (error) {
      if (!RETRYABLE.has(error.code) || attempt >= ATTEMPTS) {
        fs.rmSync(temp, { force: true });
        throw error;
      }
      pause(15 * attempt);
    }
  }
}

module.exports = { writeFileAtomic };
