// The one way any search box in Fjord Ranger searches. The main process decides:
// a website address opens the site, text searches the web (the provider's own page) or,
// with scope "local" / in offroad mode / offline, this device (fjord://search).
import type { SearchScope } from "../electron.d.ts";
import type { Suggestion } from "./types.ts";

export function dispatchSearch(text: string, scope: SearchScope = "auto") {
  const trimmed = text.trim();
  if (!trimmed) return;
  return window.electron?.searchDispatch(trimmed, scope);
}

export function openSuggestion(item: Suggestion) {
  return window.electron?.openSuggestion(item);
}
