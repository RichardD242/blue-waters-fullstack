// Local backup and restore: one ".fjordbackup" file (a plain tar archive, so it streams big offline
// maps without holding them in memory, and any tar tool can open it).
//
// In it: bookmarks, history, tabs, favorites, zoom and site permissions of every environment, the
// offline library, trip packs, search settings and a few preferences.
// Never in it: private tabs (never stored), military mode (memory only), cookies and site data
// (they live in chromium's sessions and are never read), the passcode, the downloads list.

const { app } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const fsp = require("node:fs/promises");

const FORMAT = "fjord-ranger-backup";
const VERSION = 1;
const BLOCK = 512;
const ENV_KEYS = ["bluewaters", "whitehighlands", "offroad"];
const ENV_FILES = ["tabs", "history", "visits", "bookmarks", "favorites", "zoom", "permissions"];
const MAX_JSON = 64 * 1024 * 1024;
// preferences that travel; the passcode, lock state and machine-specific paths stay on this computer
const APP_FIELDS = ["name", "environment", "dark", "askDownload", "importOffered"];

const userData = () => app.getPath("userData");
const libraryDir = () => path.join(userData(), "library");
const safetyDir = () => path.join(userData(), "before-restore");
const stagingDir = () => path.join(userData(), "restore-staging");

/** only these names may come out of a backup (no "..", no absolute paths, nothing else) */
const ALLOWED = new RegExp(
  `^(manifest\\.json|app\\.json|search-settings\\.json|packs\\.json|(${ENV_KEYS.join("|")})/(${ENV_FILES.join("|")})\\.json|library/[A-Za-z0-9][A-Za-z0-9._-]{0,120})$`,
);
const isJsonEntry = (name) => name.endsWith(".json");
// half-written files from an interrupted save never go into a backup
const TEMPORARY = /\.(part|new|tmp)$|\.saving\.mhtml$/;

// ---------- tar (ustar) ----------

function header(name, size, mtime) {
  const h = Buffer.alloc(BLOCK, 0);
  h.write(name, 0, 100, "utf8");
  h.write("0000644\0", 100, "ascii");
  h.write("0000000\0", 108, "ascii");
  h.write("0000000\0", 116, "ascii");
  h.write(size.toString(8).padStart(11, "0") + "\0", 124, "ascii");
  h.write(Math.floor(mtime / 1000).toString(8).padStart(11, "0") + "\0", 136, "ascii");
  h.write("        ", 148, "ascii");
  h.write("0", 156, "ascii");
  h.write("ustar\0", 257, "ascii");
  h.write("00", 263, "ascii");
  let sum = 0;
  for (const b of h) sum += b;
  h.write(sum.toString(8).padStart(6, "0") + "\0 ", 148, "ascii");
  return h;
}

function parseHeader(h) {
  if (h.every((b) => b === 0)) return null; // end of archive
  const stored = Number.parseInt(h.subarray(148, 156).toString("ascii").replace(/\0.*$/, "").trim(), 8);
  let sum = 0;
  for (let i = 0; i < BLOCK; i++) sum += i >= 148 && i < 156 ? 32 : h[i];
  if (stored !== sum) throw new Error("damaged");
  const name = h.subarray(0, 100).toString("utf8").replace(/\0.*$/s, "");
  const size = Number.parseInt(h.subarray(124, 136).toString("ascii").replace(/\0.*$/, "").trim() || "0", 8);
  const type = String.fromCharCode(h[156] || 48);
  if (!Number.isSafeInteger(size) || size < 0) throw new Error("damaged");
  return { name, size, type };
}

const padding = (size) => (BLOCK - (size % BLOCK)) % BLOCK;

// ---------- what goes in ----------

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function collect() {
  const entries = []; // { name, file } or { name, data }
  const app0 = readJson(path.join(userData(), "app.json"), {});
  const prefs = Object.fromEntries(APP_FIELDS.filter((k) => k in app0).map((k) => [k, app0[k]]));
  if (app0.mode && app0.mode !== "military") prefs.mode = app0.mode;
  entries.push({ name: "app.json", data: Buffer.from(JSON.stringify(prefs)) });
  for (const name of ["search-settings.json", "packs.json"]) {
    const file = path.join(userData(), name);
    if (fs.existsSync(file)) entries.push({ name, file });
  }
  for (const key of ENV_KEYS) {
    for (const part of ENV_FILES) {
      const file = path.join(userData(), key, `${part}.json`);
      if (fs.existsSync(file)) entries.push({ name: `${key}/${part}.json`, file });
    }
  }
  let libraryFiles = 0;
  try {
    for (const name of fs.readdirSync(libraryDir())) {
      const file = path.join(libraryDir(), name);
      if (TEMPORARY.test(name) || !fs.statSync(file).isFile() || !ALLOWED.test(`library/${name}`)) continue;
      entries.push({ name: `library/${name}`, file });
      libraryFiles++;
    }
  } catch {
    // no library yet
  }
  const count = (file) => {
    const v = readJson(file, []);
    return Array.isArray(v) ? v.length : Array.isArray(v?.packs) ? v.packs.length : Array.isArray(v?.items) ? v.items.length : 0;
  };
  const summary = {
    bookmarks: ENV_KEYS.reduce((n, k) => n + count(path.join(userData(), k, "bookmarks.json")), 0),
    visits: ENV_KEYS.reduce((n, k) => n + count(path.join(userData(), k, "visits.json")), 0),
    resources: count(path.join(libraryDir(), "index.json")),
    packs: count(path.join(userData(), "packs.json")),
    libraryFiles,
  };
  return { entries, summary };
}

/** writes the backup to `target` (through a temporary file, so a failed backup leaves nothing half-done) */
async function create(target) {
  const { entries, summary } = collect();
  const manifest = { format: FORMAT, version: VERSION, createdAt: new Date().toISOString(), appVersion: require("../package.json").version, summary };
  const temp = `${target}.part`;
  const out = await fsp.open(temp, "w");
  let bytes = 0;
  try {
    const write = async (buffer) => {
      await out.write(buffer);
      bytes += buffer.length;
    };
    const all = [{ name: "manifest.json", data: Buffer.from(JSON.stringify(manifest)) }, ...entries];
    for (const entry of all) {
      if (entry.data) {
        await write(header(entry.name, entry.data.length, Date.now()));
        await write(entry.data);
        await write(Buffer.alloc(padding(entry.data.length)));
        continue;
      }
      const stat = await fsp.stat(entry.file);
      await write(header(entry.name, stat.size, stat.mtimeMs));
      const input = await fsp.open(entry.file, "r");
      try {
        const chunk = Buffer.alloc(1024 * 1024);
        let left = stat.size;
        while (left > 0) {
          const { bytesRead } = await input.read(chunk, 0, Math.min(chunk.length, left), stat.size - left);
          if (bytesRead === 0) throw new Error("a file changed while it was being backed up");
          await write(chunk.subarray(0, bytesRead));
          left -= bytesRead;
        }
      } finally {
        await input.close();
      }
      await write(Buffer.alloc(padding(stat.size)));
    }
    await write(Buffer.alloc(BLOCK * 2));
    await out.close();
    await fsp.rename(temp, target);
    return { ok: true, size: bytes, summary };
  } catch (error) {
    await out.close().catch(() => {});
    await fsp.rm(temp, { force: true });
    return { ok: false, error: error?.message?.startsWith("a file changed") ? error.message : "the backup couldn't be written there" };
  }
}

// ---------- reading a backup ----------

/** checks the whole file; extracts it into `into` when given. returns the manifest */
async function walk(source, into = null) {
  const input = await fsp.open(source, "r");
  try {
    const { size: total } = await input.stat();
    let offset = 0;
    let manifest = null;
    const names = new Set();
    const headerBuf = Buffer.alloc(BLOCK);
    while (offset + BLOCK <= total) {
      await input.read(headerBuf, 0, BLOCK, offset);
      const entry = parseHeader(headerBuf);
      offset += BLOCK;
      if (!entry) return { manifest, names };
      if (!["0", "\0"].includes(entry.type) || !ALLOWED.test(entry.name) || names.has(entry.name)) throw new Error("unexpected");
      if (offset + entry.size > total) throw new Error("damaged");
      if (names.size === 0 && entry.name !== "manifest.json") throw new Error("not a backup");
      names.add(entry.name);

      if (isJsonEntry(entry.name)) {
        if (entry.size > MAX_JSON) throw new Error("unexpected");
        const data = Buffer.alloc(entry.size);
        await input.read(data, 0, entry.size, offset);
        const value = JSON.parse(data.toString("utf8")); // throws on anything that isn't json
        if (entry.name === "manifest.json") {
          if (value?.format !== FORMAT || typeof value.version !== "number") throw new Error("not a backup");
          if (value.version > VERSION) throw new Error("newer");
          manifest = value;
        } else if (into) {
          await fsp.mkdir(path.dirname(path.join(into, entry.name)), { recursive: true });
          await fsp.writeFile(path.join(into, entry.name), data);
        }
      } else if (into) {
        const target = path.join(into, entry.name);
        await fsp.mkdir(path.dirname(target), { recursive: true });
        const output = await fsp.open(target, "w");
        try {
          const chunk = Buffer.alloc(1024 * 1024);
          let left = entry.size;
          let at = offset;
          while (left > 0) {
            const { bytesRead } = await input.read(chunk, 0, Math.min(chunk.length, left), at);
            if (bytesRead === 0) throw new Error("damaged");
            await output.write(chunk.subarray(0, bytesRead));
            left -= bytesRead;
            at += bytesRead;
          }
        } finally {
          await output.close();
        }
      }
      offset += entry.size + padding(entry.size);
    }
    throw new Error("damaged"); // no end marker: the file was cut off
  } finally {
    await input.close();
  }
}

const READ_ERRORS = {
  "not a backup": "this isn't a fjord ranger backup",
  newer: "this backup was made by a newer version of fjord ranger",
};

/** look at a backup before restoring it */
async function inspect(source) {
  try {
    const { manifest } = await walk(source);
    if (!manifest) return { ok: false, error: "this isn't a fjord ranger backup" };
    return { ok: true, createdAt: manifest.createdAt, summary: manifest.summary ?? {} };
  } catch (error) {
    return { ok: false, error: READ_ERRORS[error?.message] ?? "this backup is damaged or incomplete, nothing was changed" };
  }
}

// ---------- restoring ----------

const CURRENT = () => ["app.json", "search-settings.json", "packs.json", ...ENV_KEYS, "library"];

/**
 * replaces this computer's data with the backup. the backup is checked and unpacked first; the
 * current data moves to <userData>/before-restore and comes back if anything goes wrong.
 * the caller closes open files first and restarts the app afterwards.
 */
async function restore(source) {
  const staging = stagingDir();
  await fsp.rm(staging, { recursive: true, force: true });
  try {
    const { manifest } = await walk(source, staging);
    if (!manifest) throw new Error("not a backup");
  } catch (error) {
    await fsp.rm(staging, { recursive: true, force: true });
    return { ok: false, error: READ_ERRORS[error?.message] ?? "this backup is damaged or incomplete, nothing was changed" };
  }

  // the passcode and lock of this computer stay; preferences come from the backup
  const current = readJson(path.join(userData(), "app.json"), {});
  const restored = readJson(path.join(staging, "app.json"), {});
  const merged = { ...current, ...Object.fromEntries(Object.entries(restored).filter(([k]) => [...APP_FIELDS, "mode"].includes(k))) };
  if (merged.mode === "military") merged.mode = "normal";
  merged.migrated = true;
  await fsp.writeFile(path.join(staging, "app.json"), JSON.stringify(merged, null, 2));

  const safety = safetyDir();
  await fsp.rm(safety, { recursive: true, force: true });
  await fsp.mkdir(safety, { recursive: true });
  const moved = [];
  try {
    for (const name of CURRENT()) {
      const from = path.join(userData(), name);
      if (!fs.existsSync(from)) continue;
      await fsp.rename(from, path.join(safety, name));
      moved.push(name);
    }
    for (const name of await fsp.readdir(staging)) {
      await fsp.rename(path.join(staging, name), path.join(userData(), name));
    }
  } catch {
    // put everything back the way it was
    for (const name of CURRENT()) {
      if (!moved.includes(name)) await fsp.rm(path.join(userData(), name), { recursive: true, force: true }).catch(() => {});
    }
    for (const name of moved) {
      await fsp.rm(path.join(userData(), name), { recursive: true, force: true }).catch(() => {});
      await fsp.rename(path.join(safety, name), path.join(userData(), name)).catch(() => {});
    }
    await fsp.rm(staging, { recursive: true, force: true });
    return { ok: false, error: "the backup couldn't be put in place (a file may be in use); your data is unchanged" };
  }
  await fsp.rm(staging, { recursive: true, force: true });
  // the search index is rebuilt from the restored data on the next start
  return { ok: true, safety };
}

module.exports = { create, inspect, restore, FORMAT };
