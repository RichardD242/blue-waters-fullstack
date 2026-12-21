// Search settings, kept by the main process (never in the page's localStorage).
//   <userData>/search-settings.json  { provider, searxngUrl, language }
//   <userData>/brave-key.bin         the Brave key, encrypted with Electron's safeStorage
// If safeStorage isn't available, the key lives in memory for this session only.

const { app, safeStorage } = require("electron");
const path = require("node:path");
const fs = require("node:fs");

const PROVIDERS = ["searxng", "brave", "none"];
const DEFAULTS = { provider: "searxng", searxngUrl: "http://localhost:8888", language: "de-AT" };

const settingsFile = () => path.join(app.getPath("userData"), "search-settings.json");
const keyFile = () => path.join(app.getPath("userData"), "brave-key.bin");

let sessionKey = null; // fallback when the key can't be encrypted

function canEncrypt() {
  try {
    return safeStorage.isEncryptionAvailable();
  } catch {
    return false;
  }
}

function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function read() {
  try {
    const stored = JSON.parse(fs.readFileSync(settingsFile(), "utf8"));
    return {
      provider: PROVIDERS.includes(stored.provider) ? stored.provider : DEFAULTS.provider,
      searxngUrl: isHttpUrl(stored.searxngUrl) ? stored.searxngUrl : DEFAULTS.searxngUrl,
      language: typeof stored.language === "string" && stored.language ? stored.language : DEFAULTS.language,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

/** validates and saves; returns { ok: true, settings } or { ok: false, error } */
function write(patch) {
  const next = { ...read() };
  if (patch.provider !== undefined) {
    if (!PROVIDERS.includes(patch.provider)) return { ok: false, error: "unknown results source" };
    next.provider = patch.provider;
  }
  if (patch.searxngUrl !== undefined) {
    const url = String(patch.searxngUrl).trim().replace(/\/+$/, "");
    if (!isHttpUrl(url)) return { ok: false, error: "the address must start with http:// or https://" };
    next.searxngUrl = url;
  }
  if (patch.language !== undefined) {
    const language = String(patch.language).trim();
    if (!/^[a-zA-Z]{2}(-[a-zA-Z]{2})?$/.test(language)) return { ok: false, error: "language should look like de-AT" };
    next.language = language;
  }
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify(next, null, 2));
  return { ok: true, settings: next };
}

function getBraveKey() {
  if (sessionKey) return sessionKey;
  if (!canEncrypt()) return null;
  try {
    return safeStorage.decryptString(Buffer.from(fs.readFileSync(keyFile(), "utf8"), "base64"));
  } catch {
    return null;
  }
}

/** returns { ok, persisted } — persisted false means memory only (no OS encryption) */
function setBraveKey(key) {
  const trimmed = String(key ?? "").trim();
  if (!trimmed) return { ok: false, error: "the key is empty" };
  if (canEncrypt()) {
    fs.mkdirSync(path.dirname(keyFile()), { recursive: true });
    fs.writeFileSync(keyFile(), safeStorage.encryptString(trimmed).toString("base64"));
    sessionKey = null;
    return { ok: true, persisted: true };
  }
  sessionKey = trimmed;
  return { ok: true, persisted: false };
}

function removeBraveKey() {
  sessionKey = null;
  fs.rmSync(keyFile(), { force: true });
}

/** everything the page may see: never the key itself */
function publicSettings() {
  return {
    ...read(),
    hasBraveKey: Boolean(getBraveKey()),
    keyStorage: canEncrypt() ? "encrypted" : "session",
  };
}

module.exports = { read, write, getBraveKey, setBraveKey, removeBraveKey, publicSettings, isHttpUrl };
