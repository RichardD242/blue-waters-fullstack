// SearXNG: your own metasearch server with a JSON API (see searxng/README.md).
const { TIMEOUT_MS, SUGGEST_TIMEOUT_MS, MAX_SUGGESTIONS, normalizeResults, userAgent, networkFailure } = require("./common.cjs");

const UNREACHABLE = "can't reach your search server, is searxng running?";

const headers = () => ({ Accept: "application/json", "User-Agent": userAgent() });

async function search(query, { baseUrl, language }) {
  const url = `${baseUrl}/search?q=${encodeURIComponent(query)}&format=json&language=${encodeURIComponent(language)}`;
  let response;
  try {
    response = await fetch(url, { headers: headers(), signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    return networkFailure(error, UNREACHABLE);
  }
  if (response.status === 429) return { status: "rate-limited", results: [] };
  if (response.status === 403) {
    return { status: "error", results: [], message: "your search server refuses json, enable it in searxng/settings.yml" };
  }
  if (!response.ok) return { status: "error", results: [], message: `your search server answered with an error (${response.status})` };

  try {
    const data = await response.json();
    const items = Array.isArray(data?.results) ? data.results : [];
    return {
      status: "ok",
      results: normalizeResults(items.map((r) => ({ title: r.title, url: r.url, description: r.content }))),
    };
  } catch {
    return { status: "error", results: [], message: "your search server sent something that isn't json" };
  }
}

/** response: ["query", ["s1", "s2", ...]] */
async function suggest(query, { baseUrl }) {
  try {
    const response = await fetch(`${baseUrl}/autocompleter?q=${encodeURIComponent(query)}`, {
      headers: headers(),
      signal: AbortSignal.timeout(SUGGEST_TIMEOUT_MS),
    });
    if (!response.ok) return [];
    const data = await response.json();
    const list = Array.isArray(data) && Array.isArray(data[1]) ? data[1] : [];
    return list.filter((s) => typeof s === "string").slice(0, MAX_SUGGESTIONS);
  } catch {
    return [];
  }
}

module.exports = { search, suggest };
