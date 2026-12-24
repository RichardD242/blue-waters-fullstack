const URL_PATTERN = /^(https?:\/\/)?(localhost|\d{1,3}(\.\d{1,3}){3}|[\w-]+(\.[\w-]+)+)(:\d{1,5})?(\/\S*)?$/i;

export function looksLikeUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.includes(" ")) {
    return false;
  }
  return URL_PATTERN.test(trimmed);
}

export function normalizeUrl(value: string): string {
  const trimmed = value.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return /^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/|$)/i.test(trimmed) ? `http://${trimmed}` : `https://${trimmed}`;
}

export function hostnameOf(value: string): string {
  try {
    return new URL(normalizeUrl(value)).hostname.replace(/^www\./, "");
  } catch {
    return value;
  }
}

// older versions opened searches as duckduckgo / startpage / ecosia pages; old saved tabs get turned back into searches
const LEGACY_SEARCH_HOSTS = ["duckduckgo.com", "startpage.com", "ecosia.org"];

/** if url is an old search engine results page, return its search text */
export function queryFromSearchUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "");
    const query = parsed.searchParams.get("q");
    return LEGACY_SEARCH_HOSTS.includes(host) && query ? query : null;
  } catch {
    return null;
  }
}
