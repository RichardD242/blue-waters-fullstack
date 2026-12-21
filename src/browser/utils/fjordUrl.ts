// Fjord Ranger's own pages have their own address scheme, like a real browser:
//   fjord://home   fjord://search?q=…   fjord://history   fjord://offline   fjord://offline/<saved page>
import type { Tab } from "../types.ts";

export const FJORD_SCHEME = "fjord://";

export type FjordPage = { page: "home" } | { page: "history" } | { page: "offline" } | { page: "search"; query: string };

export function isFjordUrl(value: string): boolean {
  return /^fjord:(\/\/)?[a-z]*/i.test(value.trim());
}

/** "fjord://search?q=wetter+wien" -> { page: "search", query: "wetter wien" }; unknown pages go home */
export function parseFjordUrl(value: string): FjordPage {
  const rest = value.trim().replace(/^fjord:(\/\/)?/i, "");
  const [path, search = ""] = rest.split("?");
  const page = path.replace(/\/+$/, "").toLowerCase();
  if (page === "history") return { page: "history" };
  if (page === "offline") return { page: "offline" };
  if (page === "search") {
    const query = new URLSearchParams(search).get("q")?.trim();
    if (query) return { page: "search", query };
  }
  return { page: "home" };
}

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "page";

/** what the address bar shows for a tab */
export function addressFor(tab: Tab): string {
  switch (tab.mode) {
    case "home":
      return `${FJORD_SCHEME}home`;
    case "history":
      return `${FJORD_SCHEME}history`;
    case "offline":
      return `${FJORD_SCHEME}offline`;
    case "search":
      return `${FJORD_SCHEME}search?${new URLSearchParams({ q: tab.query })}`;
    case "site":
      // saved offline pages are files on this computer; show them as fjord pages too
      return tab.url.startsWith("file:") ? `${FJORD_SCHEME}offline/${slug(tab.title)}` : tab.url;
  }
}
