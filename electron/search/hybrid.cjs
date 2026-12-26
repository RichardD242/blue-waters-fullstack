// Fjord Hybrid Search: one way in, two kinds of search.
//   web:   the selected provider's own results page, opened as a normal page in the tab
//   local: fjord://search?q=… — Fjord Ranger's own index of what is saved on this computer
// Every search box (address bar, home page, history, local results, offroad) goes through dispatch().

const { net } = require("electron");
const providers = require("./providers.cjs");
const searchSettings = require("../settings.cjs");
const localIndex = require("../localindex.cjs");
const library = require("../library.cjs");
const packs = require("../packs.cjs");
const store = require("../store.cjs");

const FJORD_URL = /^fjord:\/\/(home|search|history|offline|settings|bookmarks|downloads|packs|maps|atlas|about|suggestions)(?=$|[/?#])/i;
const isFjordUrl = (value) => FJORD_URL.test(String(value).trim());

// same rules as the address bar (src/browser/utils/url.ts)
const URL_PATTERN = /^(https?:\/\/)?(localhost|\d{1,3}(\.\d{1,3}){3}|[\w-]+(\.[\w-]+)+)(:\d{1,5})?(\/\S*)?$/i;
const looksLikeUrl = (value) => !/\s/.test(value) && URL_PATTERN.test(value);
// like chrome: local addresses (localhost, ip numbers) default to http, everything else to https
const normalizeUrl = (value) => {
  if (/^https?:\/\//i.test(value)) return value;
  return /^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/|$)/i.test(value) ? `http://${value}` : `https://${value}`;
};

const isOnline = () => {
  try {
    return net.isOnline();
  } catch {
    return true;
  }
};

const localSearchUrl = (query) => `fjord://search?${new URLSearchParams({ q: query })}`;

/**
 * what to open for what someone typed.
 * scope: "auto" (web when connected, on this device in offroad mode or offline), "web", "local"
 */
function resolve(text, scope = "auto", mode = "normal") {
  const input = String(text ?? "").trim().slice(0, 2000);
  if (!input) return null;
  if (isFjordUrl(input)) return { url: input, kind: "page" };
  if (looksLikeUrl(input)) return { url: normalizeUrl(input), kind: "visit" };
  const query = input.slice(0, 300);
  const local = scope === "local" || (scope === "auto" && (mode === "offroad" || !isOnline()));
  if (local) return { url: localSearchUrl(query), kind: "local", query };
  const { engine, customTemplate } = searchSettings.read();
  return { url: providers.searchUrl(query, engine, customTemplate), kind: "web", query };
}

// ---------- the local index stays in step with the source data ----------

const historyDocs = (key) =>
  store.getHistory(key).map((q, i) => ({ id: `${key}:history:${q}`, title: q, body: "", url: "", meta: { query: q, time: Date.now() - i * 60_000 } }));
const visitDocs = (key) =>
  store.getVisits(key).map((v) => ({ id: `${key}:visit:${v.url}`, title: v.title || v.url, body: "", url: v.url, meta: { time: v.time } }));
const bookmarkDocs = (key) =>
  store.getBookmarks(key).map((b) => ({ id: `${key}:bookmark:${b.url}`, title: b.title, body: b.description ?? "", url: b.url, meta: { time: b.addedAt ?? 0 } }));

/** what: "queries" (past searches only), "history" (searches and visited pages), "bookmarks" or "all" */
function reindex(key, what) {
  if (key === "military") return; // never indexed
  try {
    if (what === "queries" || what === "history" || what === "all") localIndex.replaceAll(key, "history", historyDocs(key));
    if (what === "history" || what === "all") localIndex.replaceAll(key, "visit", visitDocs(key));
    if (what === "bookmarks" || what === "all") localIndex.replaceAll(key, "bookmark", bookmarkDocs(key));
  } catch (error) {
    console.error("fjord index:", error.message);
  }
}

function reindexLibrary() {
  try {
    localIndex.replaceAll("library", "resource", library.indexDocs());
  } catch (error) {
    console.error("fjord index:", error.message);
  }
  reindexPacks();
}

/** packs only (a checklist tick doesn't need every saved document read again) */
function reindexPacks() {
  try {
    localIndex.replaceAll("library", "pack", packs.indexDocs());
  } catch (error) {
    console.error("fjord index:", error.message);
  }
}

/** rebuild everything a little at a time, so startup never waits for it */
function rebuildAll() {
  const jobs = [...store.DISK_KEYS.map((key) => () => reindex(key, "all")), reindexLibrary];
  const next = () => {
    const job = jobs.shift();
    if (!job) return;
    job();
    setImmediate(next);
  };
  setImmediate(next);
}

function indexVisit(key, visit) {
  if (!visit || key === "military") return;
  try {
    localIndex.upsert({ id: `${key}:visit:${visit.url}`, scope: key, kind: "visit", title: visit.title || visit.url, url: visit.url, meta: { time: visit.time } });
  } catch {}
}

// ---------- local search ----------

const scopesFor = (key) => (key === "military" ? ["library"] : [key, "library"]);

/** results for fjord://search, newest data from the index */
function searchLocal(query, key) {
  const started = Date.now();
  let rows = [];
  try {
    rows = localIndex.search(query, scopesFor(key));
  } catch (error) {
    console.error("fjord search:", error.message);
  }
  const lower = String(query).trim().toLowerCase();
  // the search itself was just added to the history; don't show it as its own result
  const rowsShown = rows.filter((row) => !(row.kind === "history" && row.title.toLowerCase() === lower));
  // what is really saved on this computer comes first, then packs, bookmarks and visited pages;
  // past searches last (they only repeat a web search). within a group the index order stays
  const RANK = { resource: 0, pack: 1, bookmark: 2, visit: 3, history: 4 };
  rowsShown.sort((a, b) => (RANK[a.kind] ?? 5) - (RANK[b.kind] ?? 5));
  const results = rowsShown.map((row) => {
    const meta = row.meta ?? {};
    if (row.kind === "pack") {
      return { id: row.id, type: "pack", title: row.title, url: "", snippet: row.snippet, packId: meta.packId, savedAt: meta.time, available: true };
    }
    if (row.kind === "resource") {
      return {
        id: row.id,
        type: meta.kind ?? "page", // page | pdf | document | note | route | map | image
        title: row.title,
        url: row.url,
        snippet: row.snippet,
        itemId: meta.itemId,
        savedAt: meta.time,
        size: meta.size,
        available: Boolean(meta.available),
      };
    }
    // history / visit / bookmark: online-only entries, they point to a website or a past search
    return { id: row.id, type: row.kind, title: row.title, url: row.url, snippet: row.snippet, query: meta.query, savedAt: meta.time, available: false };
  });
  return { results, elapsedMs: Date.now() - started, online: isOnline() };
}

// ---------- suggestions: only from this computer, never from the network ----------

function suggest(text, { key, tabs, mode }) {
  const input = String(text ?? "").trim();
  if (!input) return [];
  const lower = input.toLowerCase();
  const items = [];
  const seen = new Set();
  const add = (item) => {
    const id = `${item.type}:${item.value}`;
    if (seen.has(id) || items.length >= 9) return;
    seen.add(id);
    items.push(item);
  };

  // the main action for exactly what was typed
  if (isFjordUrl(input)) add({ type: "visit", label: `open ${input.toLowerCase()}`, value: input });
  else if (looksLikeUrl(input)) add({ type: "visit", label: `visit ${input.replace(/^https?:\/\//i, "").replace(/\/$/, "")}`, value: normalizeUrl(input) });
  else {
    const preferLocal = mode === "offroad" || !isOnline();
    const web = { type: "search", label: `search the web for "${input}"`, value: input };
    const device = { type: "device", label: `find "${input}" on this device`, value: input };
    for (const item of preferLocal ? [device, web] : [web, device]) add(item);
  }

  const matches = (...fields) => fields.some((f) => String(f ?? "").toLowerCase().includes(lower));
  // fjord atlas lives in offroad mode only
  if (mode === "offroad" && lower.length >= 3 && ("fjord atlas".includes(lower) || "atlas".startsWith(lower) || /^(offline )?maps? (maker|making)|^make (an? )?(offline )?map/.test(lower))) {
    add({ type: "page", label: "Fjord Atlas", value: "fjord://atlas", detail: "make an offline map of an area" });
  }
  for (const tab of tabs ?? []) {
    if (/^https?:/i.test(tab.url) && matches(tab.title, tab.url)) add({ type: "tab", label: tab.title || tab.url, value: tab.url, tabId: tab.id, detail: "open tab" });
  }
  if (key !== "military") {
    for (const b of store.getBookmarks(key)) if (matches(b.title, b.url)) add({ type: "bookmark", label: b.title, value: b.url, detail: b.url });
    for (const q of store.getHistory(key)) if (q.toLowerCase().includes(lower) && q.toLowerCase() !== lower) add({ type: "history", label: q, value: q });
    for (const v of store.getVisits(key).slice(0, 400)) if (matches(v.title, v.url)) add({ type: "page", label: v.title || v.url, value: v.url, detail: v.url });
  }
  try {
    for (const row of localIndex.search(input, ["library"]).slice(0, 3)) {
      if (row.kind === "pack") add({ type: "page", label: row.title, value: `fjord://packs/${row.meta?.packId}`, detail: "trip pack" });
      else add({ type: "saved", label: row.title, value: row.meta?.itemId ?? "", detail: "available offline" });
    }
  } catch {}
  return items;
}

module.exports = { resolve, suggest, searchLocal, reindex, reindexLibrary, reindexPacks, rebuildAll, indexVisit, isFjordUrl, looksLikeUrl, localSearchUrl };
