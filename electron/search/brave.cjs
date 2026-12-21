// Brave Search API (official, needs a key: https://brave.com/search/api/).
const { TIMEOUT_MS, SUGGEST_TIMEOUT_MS, MAX_SUGGESTIONS, normalizeResults, userAgent, networkFailure } = require("./common.cjs");

const API = "https://api.search.brave.com/res/v1";

const headers = (key) => ({ Accept: "application/json", "X-Subscription-Token": key, "User-Agent": userAgent() });

async function search(query, { key }) {
  let response;
  try {
    response = await fetch(`${API}/web/search?q=${encodeURIComponent(query)}&count=10`, {
      headers: headers(key),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    return networkFailure(error, "can't reach brave search right now");
  }
  if (response.status === 429) return { status: "rate-limited", results: [] };
  if (response.status === 401 || response.status === 403 || response.status === 422) {
    return { status: "error", results: [], message: "check your brave api key" };
  }
  if (!response.ok) return { status: "error", results: [], message: `brave search answered with an error (${response.status})` };

  try {
    const data = await response.json();
    const items = Array.isArray(data?.web?.results) ? data.web.results : [];
    return {
      status: "ok",
      results: normalizeResults(items.map((r) => ({ title: r.title, url: r.url, description: r.description }))),
    };
  } catch {
    return { status: "error", results: [], message: "brave search sent something unexpected" };
  }
}

/** response: { results: [{ query }] } */
async function suggest(query, { key }) {
  try {
    const response = await fetch(`${API}/suggest/search?q=${encodeURIComponent(query)}&count=${MAX_SUGGESTIONS}`, {
      headers: headers(key),
      signal: AbortSignal.timeout(SUGGEST_TIMEOUT_MS),
    });
    if (!response.ok) return [];
    const data = await response.json();
    const list = Array.isArray(data?.results) ? data.results.map((r) => r?.query) : [];
    return list.filter((s) => typeof s === "string").slice(0, MAX_SUGGESTIONS);
  } catch {
    return [];
  }
}

module.exports = { search, suggest };
