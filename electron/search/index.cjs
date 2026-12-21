// Web search for Fjord Ranger. Results always come back as JSON from a legitimate source
// (your SearXNG server or the Brave Search API) and are drawn in fjord ranger's own design.
//
// search(query, { cache }) always resolves to
//   { status: "ok" | "error" | "offline" | "not-configured" | "rate-limited", results, cached?, message? }

const settings = require("../settings.cjs");
const searxng = require("./searxng.cjs");
const brave = require("./brave.cjs");
const { isOnline } = require("./common.cjs");

const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX = 100;
const MAX_QUERY = 300;

const cache = new Map(); // key -> { at, results }
const inFlight = new Map(); // key -> Promise

/** which provider to use right now, or why there is none */
function resolveProvider() {
  const current = settings.read();
  if (current.provider === "searxng") {
    return { name: "searxng", impl: searxng, options: { baseUrl: current.searxngUrl, language: current.language } };
  }
  if (current.provider === "brave") {
    const key = settings.getBraveKey();
    if (!key) return { missing: "add your brave api key in settings → search" };
    return { name: "brave", impl: brave, options: { key } };
  }
  return { missing: "choose a results source in settings → search" };
}

async function search(rawQuery, options = {}) {
  const useCache = options.cache !== false;
  const query = typeof rawQuery === "string" ? rawQuery.trim().slice(0, MAX_QUERY) : "";
  if (!query) return { status: "ok", results: [] };

  const provider = resolveProvider();
  if (provider.missing) return { status: "not-configured", results: [], message: provider.missing };
  if (!isOnline()) return { status: "offline", results: [] };

  const key = `${provider.name}:${JSON.stringify(provider.options.language ?? "")}:${query.toLowerCase()}`;
  if (useCache) {
    const cached = cache.get(key);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) return { status: "ok", results: cached.results, cached: true };
    if (inFlight.has(key)) return inFlight.get(key);
  }

  const run = provider.impl.search(query, provider.options).catch(() => ({ status: "error", results: [] }));
  if (useCache) {
    inFlight.set(key, run);
    run.then((result) => {
      inFlight.delete(key);
      if (result.status === "ok") {
        cache.set(key, { at: Date.now(), results: result.results });
        while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
      }
    });
  }
  return run;
}

/** live suggestions from the same provider; [] when none is configured or anything fails */
async function suggest(rawQuery) {
  const query = typeof rawQuery === "string" ? rawQuery.trim().slice(0, 200) : "";
  if (!query) return [];
  const provider = resolveProvider();
  if (provider.missing) return [];
  return provider.impl.suggest(query, provider.options).catch(() => []);
}

/** one real query against the chosen provider, for the "test" button in settings */
async function test(providerName) {
  const current = settings.read();
  const name = providerName ?? current.provider;
  if (name === "none") return { ok: false, message: "no results source selected" };
  const result =
    name === "brave"
      ? settings.getBraveKey()
        ? await brave.search("fjord", { key: settings.getBraveKey() })
        : { status: "not-configured", message: "add your brave api key first" }
      : await searxng.search("fjord", { baseUrl: current.searxngUrl, language: current.language });
  if (result.status === "ok") return { ok: true, message: `works, ${result.results.length} results` };
  if (result.status === "rate-limited") return { ok: false, message: "rate limited, try again in a minute" };
  if (result.status === "offline") return { ok: false, message: "you're offline" };
  return { ok: false, message: result.message ?? "didn't work" };
}

/** forget cached results, e.g. after switching provider */
function clearCache() {
  cache.clear();
}

module.exports = { search, suggest, test, clearCache };
