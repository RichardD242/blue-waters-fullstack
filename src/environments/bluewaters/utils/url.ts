const URL_PATTERN = /^(https?:\/\/)?([\w-]+(\.[\w-]+)+)(\/[\w-./?%&=]*)?$/;

export function looksLikeUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.includes(" ")) {
    return false;
  }
  return URL_PATTERN.test(trimmed);
}

export function normalizeUrl(value: string): string {
  const trimmed = value.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function hostnameOf(value: string): string {
  try {
    return new URL(normalizeUrl(value)).hostname.replace(/^www\./, "");
  } catch {
    return value;
  }
}

export type SearchEngine = "duckduckgo" | "startpage" | "ecosia";

export const DEFAULT_SEARCH_ENGINE: SearchEngine = "duckduckgo";

export const SEARCH_ENGINES: Record<SearchEngine, { label: string; template: string; host: string }> = {
  duckduckgo: { label: "DuckDuckGo", template: "https://duckduckgo.com/?q=%s", host: "duckduckgo.com" },
  startpage: { label: "Startpage", template: "https://www.startpage.com/do/search?q=%s", host: "startpage.com" },
  ecosia: { label: "Ecosia", template: "https://www.ecosia.org/search?q=%s", host: "ecosia.org" },
};

export function isSearchEngine(value: unknown): value is SearchEngine {
  return typeof value === "string" && value in SEARCH_ENGINES;
}

export function searchUrl(query: string, engine: SearchEngine = DEFAULT_SEARCH_ENGINE): string {
  return SEARCH_ENGINES[engine].template.replace("%s", encodeURIComponent(query.trim()));
}

/** if url is a results page of one of our search engines, return its search text */
export function queryFromSearchUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "");
    const isEngine = Object.values(SEARCH_ENGINES).some((engine) => host === engine.host);
    const query = parsed.searchParams.get("q");
    return isEngine && query ? query : null;
  } catch {
    return null;
  }
}
