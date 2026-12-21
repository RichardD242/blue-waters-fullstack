// Free web search: fetches DuckDuckGo's lightweight HTML results page and parses it.
// No API key. Built to stay polite so we don't get blocked:
//   - only runs when the user submits a search (never per keystroke)
//   - identical searches are answered from an in-memory cache for 10 minutes
//   - at most one request at a time, with a minimum gap between requests
//   - identical searches already in flight share one request
//   - if DuckDuckGo shows its bot check, we stop asking for a few minutes
//     and the app falls back to opening the normal results page instead

const ENDPOINT = "https://html.duckduckgo.com/html/";
const REGION = "at-de";
const TIMEOUT_MS = 8000;
const MIN_GAP_MS = 1500;
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX = 100;
const BLOCK_COOLDOWN_MS = 5 * 60 * 1000;
const MAX_RESULTS = 10;

const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml",
  "Accept-Language": "de-AT,de;q=0.9,en;q=0.8",
};

const cache = new Map(); // key -> { at, results }
const inFlight = new Map(); // key -> Promise
let queue = Promise.resolve();
let lastRequestAt = 0;
let blockedUntil = 0;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'", "#x27": "'" };

function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (match, code) => {
    const lower = code.toLowerCase();
    if (lower in ENTITIES) return ENTITIES[lower];
    if (lower.startsWith("#x")) return String.fromCodePoint(parseInt(lower.slice(2), 16));
    if (lower.startsWith("#")) return String.fromCodePoint(parseInt(lower.slice(1), 10));
    return match;
  });
}

function cleanText(html) {
  return decodeEntities(html.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
}

// result links go through duckduckgo.com/l/?uddg=<real url>
function realUrl(href) {
  try {
    const decoded = decodeEntities(href);
    const parsed = new URL(decoded.startsWith("//") ? `https:${decoded}` : decoded);
    const target = parsed.searchParams.get("uddg");
    const url = target ?? parsed.href;
    return /^https?:\/\//i.test(url) ? url : null;
  } catch {
    return null;
  }
}

function parseResults(html) {
  const results = [];
  const seen = new Set();
  const blocks = html.split(/<div class="result results_links/).slice(1);

  for (const block of blocks) {
    if (results.length >= MAX_RESULTS) break;
    const head = block.slice(0, 200);
    if (head.includes("result--ad")) continue;

    const link = block.match(/<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!link) continue;
    const url = realUrl(link[1]);
    if (!url || seen.has(url)) continue;
    if (/^https?:\/\/(www\.)?duckduckgo\.com\/y\.js/i.test(url)) continue; // ad redirect

    const snippet = block.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/);
    seen.add(url);
    results.push({
      title: cleanText(link[2]) || url,
      url,
      description: snippet ? cleanText(snippet[1]) : "",
    });
  }
  return results;
}

function looksBlocked(status, html) {
  if (status === 202 || status === 403 || status === 429) return true;
  return /anomaly-modal|challenge-form|bots use DuckDuckGo too/i.test(html);
}

async function fetchResults(query) {
  // keep a polite gap between requests
  const wait = lastRequestAt + MIN_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt = Date.now();

  const url = `${ENDPOINT}?q=${encodeURIComponent(query)}&kl=${REGION}`;
  const response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const html = await response.text();

  if (looksBlocked(response.status, html)) {
    blockedUntil = Date.now() + BLOCK_COOLDOWN_MS;
    return { status: "blocked", results: [] };
  }
  if (!response.ok) return { status: "error", results: [] };
  return { status: "ok", results: parseResults(html) };
}

/**
 * always resolves: { status: "ok" | "blocked" | "error", results: [{ title, url, description }] }
 * options.cache = false (military mode): never read from or write to the cache
 */
async function search(rawQuery, options = {}) {
  const useCache = options.cache !== false;
  const query = typeof rawQuery === "string" ? rawQuery.trim().slice(0, 300) : "";
  if (!query) return { status: "ok", results: [] };

  const key = query.toLowerCase();
  const cached = useCache ? cache.get(key) : null;
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return { status: "ok", results: cached.results, cached: true };
  }
  if (Date.now() < blockedUntil) return { status: "blocked", results: [] };
  if (useCache && inFlight.has(key)) return inFlight.get(key);

  // one request at a time
  const run = queue.then(async () => {
    try {
      if (Date.now() < blockedUntil) return { status: "blocked", results: [] };
      const result = await fetchResults(query);
      if (result.status === "ok" && useCache) {
        cache.set(key, { at: Date.now(), results: result.results });
        while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
      }
      return result;
    } catch {
      return { status: "error", results: [] };
    }
  });
  queue = run.catch(() => {});
  if (useCache) {
    inFlight.set(key, run);
    run.finally(() => inFlight.delete(key));
  }
  return run;
}

module.exports = { search, parseResults };
