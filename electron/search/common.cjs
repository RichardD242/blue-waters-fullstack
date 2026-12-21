// Shared bits for the search providers.
const { app, net } = require("electron");

const TIMEOUT_MS = 8000;
const SUGGEST_TIMEOUT_MS = 2000;
const MAX_RESULTS = 10;
const MAX_SUGGESTIONS = 6;

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'", "#x27": "'" };

function decodeEntities(text) {
  return String(text).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (match, code) => {
    const lower = code.toLowerCase();
    if (lower in ENTITIES) return ENTITIES[lower];
    if (lower.startsWith("#x")) return String.fromCodePoint(parseInt(lower.slice(2), 16));
    if (lower.startsWith("#")) return String.fromCodePoint(parseInt(lower.slice(1), 10));
    return match;
  });
}

/** strip html tags (e.g. Brave's <strong>), decode entities, collapse whitespace */
function cleanText(html) {
  return decodeEntities(String(html ?? "").replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
}

const isHttpUrl = (url) => typeof url === "string" && /^https?:\/\//i.test(url);

/** honest identification, no fake browser user-agent */
const userAgent = () => `FjordRanger/${app.getVersion()}`;

/** keep only http(s) results, unique by url, at most MAX_RESULTS */
function normalizeResults(items) {
  const seen = new Set();
  const results = [];
  for (const item of items) {
    if (results.length >= MAX_RESULTS) break;
    if (!isHttpUrl(item.url) || seen.has(item.url)) continue;
    seen.add(item.url);
    results.push({ title: cleanText(item.title) || item.url, url: item.url, description: cleanText(item.description) });
  }
  return results;
}

const isOnline = () => {
  try {
    return net.isOnline();
  } catch {
    return true;
  }
};

/** turn a thrown fetch error into a status the page understands */
function networkFailure(error, unreachableMessage) {
  if (!isOnline()) return { status: "offline", results: [] };
  if (error?.name === "TimeoutError" || error?.name === "AbortError") {
    return { status: "error", results: [], message: "the search took too long, try again" };
  }
  const code = error?.cause?.code ?? error?.code;
  if (["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ECONNRESET", "EHOSTUNREACH"].includes(code)) {
    return { status: "error", results: [], message: unreachableMessage };
  }
  return { status: "error", results: [], message: unreachableMessage };
}

module.exports = {
  TIMEOUT_MS,
  SUGGEST_TIMEOUT_MS,
  MAX_SUGGESTIONS,
  cleanText,
  decodeEntities,
  normalizeResults,
  userAgent,
  isOnline,
  networkFailure,
};
