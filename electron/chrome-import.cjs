// Bring bookmarks and browsing history over from Google Chrome, read-only.
// Only two files of a chrome profile are ever read: "Bookmarks" (json) and "History" (sqlite,
// copied to a temporary file first so chrome's own file is never opened for writing or locked).
// Passwords (Login Data), cookies, payment and form data (Web Data) are never touched.

const { app } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { randomUUID } = require("node:crypto");

const MAX_HISTORY = 5000;

/** where chrome (and chromium) keep their profiles on this system */
function userDataDirs() {
  const home = os.homedir();
  if (process.platform === "win32") {
    const local = process.env.LOCALAPPDATA || path.join(home, "AppData", "Local");
    return [path.join(local, "Google", "Chrome", "User Data"), path.join(local, "Chromium", "User Data")];
  }
  if (process.platform === "darwin") {
    return [path.join(home, "Library", "Application Support", "Google", "Chrome"), path.join(home, "Library", "Application Support", "Chromium")];
  }
  return [path.join(home, ".config", "google-chrome"), path.join(home, ".config", "chromium")];
}

/** [{ id, name, dir, hasBookmarks, hasHistory }] for every chrome profile found */
function profiles() {
  const found = [];
  for (const root of userDataDirs()) {
    if (!fs.existsSync(root)) continue;
    let names = {};
    try {
      names = JSON.parse(fs.readFileSync(path.join(root, "Local State"), "utf8"))?.profile?.info_cache ?? {};
    } catch {}
    let dirs = [];
    try {
      dirs = fs.readdirSync(root).filter((d) => d === "Default" || /^Profile \d+$/.test(d));
    } catch {}
    for (const d of dirs) {
      const dir = path.join(root, d);
      const hasBookmarks = fs.existsSync(path.join(dir, "Bookmarks"));
      const hasHistory = fs.existsSync(path.join(dir, "History"));
      if (!hasBookmarks && !hasHistory) continue;
      found.push({
        id: Buffer.from(dir).toString("base64url"),
        name: String(names[d]?.name || d),
        browser: root.includes("Chromium") ? "Chromium" : "Chrome",
        hasBookmarks,
        hasHistory,
      });
    }
  }
  return found;
}

/** only directories that profiles() itself found may be read */
function dirFor(id) {
  let dir;
  try {
    dir = Buffer.from(String(id), "base64url").toString();
  } catch {
    return null;
  }
  const allowed = userDataDirs().some((root) => path.dirname(dir) === root);
  return allowed && fs.existsSync(dir) ? dir : null;
}

// chrome stores times as microseconds since 1601-01-01
const chromeTime = (value) => {
  try {
    const ms = Number(BigInt(String(value || "0")) / 1000n) - 11644473600000;
    return ms > 0 ? ms : 0;
  } catch {
    return 0;
  }
};

/** [{ title, url, folder, addedAt }], folders kept as a path like "bookmarks bar/travel" */
function readBookmarks(dir) {
  const data = JSON.parse(fs.readFileSync(path.join(dir, "Bookmarks"), "utf8"));
  const out = [];
  const rootNames = { bookmark_bar: "bookmarks bar", other: "other bookmarks", synced: "mobile bookmarks" };
  const walk = (node, folder) => {
    if (!node || out.length >= 20000) return;
    if (node.type === "url") {
      if (/^https?:\/\//i.test(node.url ?? "")) out.push({ title: String(node.name || node.url).slice(0, 300), url: node.url, folder, addedAt: chromeTime(node.date_added) });
    } else if (node.type === "folder" && Array.isArray(node.children)) {
      const sub = [folder, node.name].filter(Boolean).join("/");
      for (const child of node.children) walk(child, sub);
    }
  };
  for (const [key, root] of Object.entries(data.roots ?? {})) {
    if (!root || !Array.isArray(root.children)) continue;
    for (const child of root.children) walk(child, rootNames[key] ?? key);
  }
  return out;
}

// chrome keeps recent changes in History-wal (or, in older versions, History-journal) until it
// checkpoints them into History. a snapshot copies all of them together and only counts if none of
// them changed while copying; sqlite then applies the committed changes to the copy.
const HISTORY_FILES = ["History", "History-wal", "History-journal"];
const SNAPSHOT_TRIES = 4;

const fileState = (dir) =>
  HISTORY_FILES.map((name) => {
    try {
      const st = fs.statSync(path.join(dir, name));
      return `${name}:${st.size}:${st.mtimeMs}`;
    } catch {
      return `${name}:-`;
    }
  }).join("|");

function snapshot(dir, into) {
  for (let attempt = 0; attempt < SNAPSHOT_TRIES; attempt++) {
    const before = fileState(dir);
    for (const name of HISTORY_FILES) fs.rmSync(path.join(into, name), { force: true });
    for (const name of HISTORY_FILES) {
      const from = path.join(dir, name);
      if (fs.existsSync(from)) fs.copyFileSync(from, path.join(into, name));
    }
    if (fileState(dir) === before) return true;
  }
  return false; // chrome kept writing while we copied
}

/** [{ url, title, time }] newest first, from a consistent snapshot of chrome's history (never chrome's own files) */
function readHistory(dir) {
  const { DatabaseSync } = require("node:sqlite");
  const tmp = path.join(app.getPath("temp"), `fjord-chrome-history-${randomUUID()}`);
  fs.mkdirSync(tmp, { recursive: true });
  try {
    let stable;
    try {
      stable = snapshot(dir, tmp);
    } catch (error) {
      const busy = ["EBUSY", "EPERM", "EACCES"].includes(error?.code);
      throw new Error(busy ? "chrome's history is in use. close chrome and try again" : "chrome's history couldn't be read");
    }
    if (!stable) throw new Error("chrome is busy writing its history. close chrome and try again");
    let db;
    try {
      // opened read-write: this is our own copy, and sqlite needs that to apply the copied wal
      db = new DatabaseSync(path.join(tmp, "History"));
      const check = db.prepare("PRAGMA quick_check").get();
      if (Object.values(check ?? {})[0] !== "ok") throw new Error("damaged");
      return db
        .prepare(
          "SELECT url, title, CAST(last_visit_time AS TEXT) AS t FROM urls WHERE hidden = 0 AND (url LIKE 'http://%' OR url LIKE 'https://%') ORDER BY last_visit_time DESC LIMIT ?",
        )
        .all(MAX_HISTORY)
        .map((r) => ({ url: String(r.url).slice(0, 2000), title: String(r.title ?? "").slice(0, 300), time: chromeTime(r.t) }));
    } catch {
      throw new Error("chrome's history couldn't be read consistently. close chrome and try again");
    } finally {
      db?.close();
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

module.exports = { profiles, dirFor, readBookmarks, readHistory, MAX_HISTORY };
