// Search settings, kept by the main process: <userData>/search-settings.json
//   { engine: "google" | "brave" | "duckduckgo" | "custom", customTemplate: "https://…%s" }
// Older versions stored { provider: "searxng" | "brave" | "none", searxngUrl, language } and an
// encrypted brave api key; those are migrated once (the key file is no longer needed and removed).

const { app } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { PROVIDERS, DEFAULT_ENGINE, isValidTemplate } = require("./search/providers.cjs");

const ENGINES = [...Object.keys(PROVIDERS), "custom"];

const settingsFile = () => path.join(app.getPath("userData"), "search-settings.json");
const oldKeyFile = () => path.join(app.getPath("userData"), "brave-key.bin");

function writeAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 2));
  fs.renameSync(`${file}.tmp`, file);
}

function read() {
  let stored = {};
  try {
    stored = JSON.parse(fs.readFileSync(settingsFile(), "utf8"));
  } catch {
    // first run or unreadable: defaults
  }
  // migrate the old api-based settings once
  if (stored.provider && !stored.engine) {
    stored = { engine: stored.provider === "brave" ? "brave" : DEFAULT_ENGINE, customTemplate: "" };
    try {
      writeAtomic(settingsFile(), stored);
      fs.rmSync(oldKeyFile(), { force: true });
    } catch {
      // keep working with the migrated values in memory
    }
  }
  return {
    engine: ENGINES.includes(stored.engine) ? stored.engine : DEFAULT_ENGINE,
    customTemplate: typeof stored.customTemplate === "string" ? stored.customTemplate : "",
  };
}

/** validates and saves; returns { ok: true, settings } or { ok: false, error } */
function write(patch) {
  const next = read();
  if (patch.engine !== undefined) {
    if (!ENGINES.includes(patch.engine)) return { ok: false, error: "unknown search engine" };
    next.engine = patch.engine;
  }
  if (patch.customTemplate !== undefined) {
    const template = String(patch.customTemplate).trim();
    if (template && !isValidTemplate(template)) {
      return { ok: false, error: "use an https address with %s where the search goes" };
    }
    next.customTemplate = template;
  }
  if (next.engine === "custom" && !isValidTemplate(next.customTemplate)) {
    return { ok: false, error: "add a custom search address first" };
  }
  writeAtomic(settingsFile(), next);
  return { ok: true, settings: publicSettings(next) };
}

function publicSettings(current = read()) {
  return {
    ...current,
    engines: Object.entries(PROVIDERS).map(([id, p]) => ({ id, label: p.label })),
  };
}

module.exports = { read, write, publicSettings };
