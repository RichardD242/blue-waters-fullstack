// Fjord Ranger's own pages are real pages at fjord:// addresses (like chrome://):
//   fjord://home   fjord://search?q=…   fjord://history   fjord://offline   fjord://settings   fjord://atlas
// Only these names count: "fjord:test" or "fjord ranger" are searches.
import type { TabState } from "../types.ts";

export const FJORD_SCHEME = "fjord://";
const FJORD_URL = /^fjord:\/\/(home|search|history|offline|settings|bookmarks|downloads|packs|maps|atlas|about|suggestions)(?=$|[/?#])/i;

export function isFjordUrl(value: string): boolean {
  return FJORD_URL.test(value.trim());
}

export const searchAddress = (query: string) => `${FJORD_SCHEME}search?${new URLSearchParams({ q: query.trim() })}`;

/** which fjord page a url is ("home", "search", …), or null for websites */
export function fjordPage(url: string): string | null {
  return url.match(FJORD_URL)?.[1]?.toLowerCase() ?? null;
}

const slug = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "page";

/** what the address bar shows for a tab */
export function addressFor(tab: Pick<TabState, "url" | "title"> | null): string {
  if (!tab) return "";
  // saved offline pages are files on this computer; show them as fjord pages too
  if (tab.url.startsWith("file:")) return `${FJORD_SCHEME}offline/${slug(tab.title)}`;
  // real fjord urls look like "fjord://home/" or "fjord://search/?q=…"; show them without the extra slash
  return isFjordUrl(tab.url) ? tab.url.replace(/^(fjord:\/\/[a-z]+)\/(?=$|[?#])/i, "$1") : tab.url;
}
