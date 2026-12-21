// App data lives in the main process (fjord:// pages have their own origin, so localStorage
// can't be shared with the window anymore).
//   <userData>/app.json                      name, environment, mode, dark mode, passcode hash, unlocked-at
//   <userData>/<environment>/tabs.json       open tabs (session restore)
//   <userData>/<environment>/history.json    search history
//   <userData>/<environment>/bookmarks.json  bookmarks
// environment = bluewaters | whitehighlands | offroad. Military mode lives in memory only.

const { app, nativeTheme } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");

const LOCK_AFTER_MS = 30 * 60 * 1000;
const ENVIRONMENTS = ["blue-waters", "white-highlands"];
const MODES = ["normal", "military", "offroad"];
const DISK_KEYS = ["bluewaters", "whitehighlands", "offroad"];
const MAX_HISTORY = 50;

const userData = () => app.getPath("userData");
const appFile = () => path.join(userData(), "app.json");
const dataFile = (key, name) => path.join(userData(), key, `${name}.json`);

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file);
}

// ---------- app state ----------

const DEFAULT_APP = {
  name: null, // null = not asked yet, "" = skipped
  environment: null,
  mode: "normal",
  dark: null, // null = follow the system
  passcodeHash: null,
  unlockedAt: 0,
  migrated: false,
  searchWorked: false,
};

let appState = null;

function getApp() {
  if (!appState) appState = { ...DEFAULT_APP, ...readJson(appFile(), {}) };
  return appState;
}

function updateApp(patch) {
  appState = { ...getApp(), ...patch };
  writeJson(appFile(), appState);
  return appState;
}

/** where tabs/history/bookmarks live for the current environment + mode */
function dataKeyFor(state = getApp()) {
  if (state.mode === "military") return "military";
  if (state.mode === "offroad") return "offroad";
  return state.environment === "white-highlands" ? "whitehighlands" : "bluewaters";
}

const isLocked = (state = getApp()) => Boolean(state.passcodeHash) && Date.now() - (state.unlockedAt || 0) >= LOCK_AFTER_MS;

/** what the pages may see (never the passcode hash) */
function publicApp() {
  const s = getApp();
  return {
    name: s.name,
    hasName: s.name !== null,
    environment: s.environment,
    mode: s.mode,
    dark: s.dark ?? nativeTheme.shouldUseDarkColors,
    hasPasscode: Boolean(s.passcodeHash),
    locked: isLocked(s),
  };
}

/** validated changes from the pages */
function setAppFields(patch) {
  const next = {};
  if ("name" in patch) next.name = patch.name === null ? null : String(patch.name).trim().slice(0, 80);
  if ("environment" in patch) next.environment = ENVIRONMENTS.includes(patch.environment) ? patch.environment : null;
  if ("mode" in patch && MODES.includes(patch.mode)) next.mode = patch.mode;
  if ("dark" in patch && typeof patch.dark === "boolean") next.dark = patch.dark;
  return updateApp(next);
}

// same SHA-256 hex as the old renderer code, so migrated passcodes keep working
const hashPin = (pin) => crypto.createHash("sha256").update(String(pin), "utf8").digest("hex");

function setPasscode(pin) {
  if (String(pin).length < 4) return false;
  updateApp({ passcodeHash: hashPin(pin), unlockedAt: Date.now() });
  return true;
}

function unlock(pin) {
  const s = getApp();
  if (!s.passcodeHash || hashPin(pin) !== s.passcodeHash) return false;
  updateApp({ unlockedAt: Date.now() });
  return true;
}

const lock = () => updateApp({ unlockedAt: 0 });
const removePasscode = () => updateApp({ passcodeHash: null, unlockedAt: 0 });

// ---------- per-environment data ----------

const memory = new Map(); // military mode: name -> value, gone when leaving military mode

function readData(key, name, fallback) {
  if (key === "military") return memory.has(name) ? memory.get(name) : fallback;
  if (!DISK_KEYS.includes(key)) return fallback;
  return readJson(dataFile(key, name), fallback);
}

function writeData(key, name, value) {
  if (key === "military") {
    memory.set(name, value);
    return;
  }
  if (DISK_KEYS.includes(key)) writeJson(dataFile(key, name), value);
}

const dropMilitary = () => memory.clear();

function getHistory(key) {
  const list = readData(key, "history", []);
  return Array.isArray(list) ? list.filter((q) => typeof q === "string") : [];
}

/** military mode keeps no history at all */
function addHistory(key, query) {
  const q = String(query ?? "").trim().slice(0, 300);
  if (!q || key === "military") return getHistory(key);
  const next = [q, ...getHistory(key).filter((entry) => entry !== q)].slice(0, MAX_HISTORY);
  writeData(key, "history", next);
  return next;
}

const clearHistory = (key) => writeData(key, "history", []);

function getBookmarks(key) {
  const list = readData(key, "bookmarks", []);
  return (Array.isArray(list) ? list : [])
    .filter((b) => b && typeof b.url === "string")
    .map((b) => ({ title: String(b.title ?? b.url), url: b.url, description: String(b.description ?? "") }));
}

function toggleBookmark(key, bookmark) {
  if (key === "military" || !bookmark || !/^https?:\/\//i.test(bookmark.url)) return getBookmarks(key);
  const list = getBookmarks(key);
  const next = list.some((b) => b.url === bookmark.url)
    ? list.filter((b) => b.url !== bookmark.url)
    : [...list, { title: String(bookmark.title ?? bookmark.url), url: bookmark.url, description: String(bookmark.description ?? "") }];
  writeData(key, "bookmarks", next);
  return next;
}

// ---------- one-time migration from the old localStorage keys ----------

function oldTabToUrl(tab) {
  if (!tab || typeof tab !== "object") return null;
  switch (tab.mode) {
    case "home":
      return "fjord://home";
    case "history":
      return "fjord://history";
    case "offline":
      return "fjord://offline";
    case "search":
      return tab.query ? `fjord://search?${new URLSearchParams({ q: tab.query })}` : "fjord://home";
    case "site":
      return /^https?:\/\//i.test(tab.url) ? tab.url : null;
    default:
      return null;
  }
}

/** data = { localStorageKey: rawValue }. Runs once; later calls only report "already done". */
function migrate(data) {
  if (getApp().migrated) return false;
  const raw = data && typeof data === "object" ? data : {};
  const parse = (value, fallback) => {
    try {
      return JSON.parse(value);
    } catch {
      return fallback;
    }
  };

  const patch = { migrated: true };
  if (typeof raw["bluewaters:username"] === "string") patch.name = raw["bluewaters:username"];
  if (ENVIRONMENTS.includes(raw["fjordranger:environment"])) patch.environment = raw["fjordranger:environment"];
  if (MODES.includes(raw["fjordranger:mode"])) patch.mode = raw["fjordranger:mode"];
  if (raw["bluewaters:theme"] === "dark" || raw["bluewaters:theme"] === "light") patch.dark = raw["bluewaters:theme"] === "dark";
  if (/^[0-9a-f]{64}$/.test(raw["bluewaters:passcode-hash"] ?? "")) {
    patch.passcodeHash = raw["bluewaters:passcode-hash"];
    patch.unlockedAt = Number(raw["bluewaters:unlocked-at"]) || 0;
  }

  for (const [prefix, key] of [["bluewaters:", "bluewaters"], ["whitehighlands:", "whitehighlands"], ["offroad:", "offroad"]]) {
    const history = parse(raw[`${prefix}history`], null);
    if (Array.isArray(history) && history.length) writeData(key, "history", history.filter((q) => typeof q === "string"));
    const bookmarks = parse(raw[`${prefix}bookmarks`], null);
    if (Array.isArray(bookmarks) && bookmarks.length) writeData(key, "bookmarks", bookmarks);
    const tabs = parse(raw[`${prefix}tabs`], null);
    if (Array.isArray(tabs) && tabs.length) {
      const activeId = parse(raw[`${prefix}active-tab`], raw[`${prefix}active-tab`]);
      const saved = tabs
        .filter((t) => !t?.private)
        .map((t) => ({ id: t.id, url: oldTabToUrl(t), title: String(t.title ?? "") }))
        .filter((t) => t.url);
      if (saved.length) {
        const active = Math.max(0, saved.findIndex((t) => t.id === activeId));
        writeData(key, "tabs", { tabs: saved.map(({ url, title }) => ({ url, title })), active });
      }
    }
  }
  updateApp(patch);
  return true;
}

// ---------- clear all data ----------

function clearAll() {
  for (const key of DISK_KEYS) fs.rmSync(path.join(userData(), key), { recursive: true, force: true });
  fs.rmSync(appFile(), { force: true });
  memory.clear();
  appState = { ...DEFAULT_APP, migrated: true };
  writeJson(appFile(), appState);
}

module.exports = {
  getApp,
  updateApp,
  publicApp,
  setAppFields,
  dataKeyFor,
  isLocked,
  setPasscode,
  unlock,
  lock,
  removePasscode,
  readData,
  writeData,
  dropMilitary,
  getHistory,
  addHistory,
  clearHistory,
  getBookmarks,
  toggleBookmark,
  migrate,
  clearAll,
};
