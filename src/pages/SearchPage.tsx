import { useEffect, useState } from "react";
import SearchView from "../browser/views/SearchView.tsx";
import { useBookmarks } from "../browser/hooks/useBookmarks.ts";
import { dispatchSearch } from "../browser/search.ts";
import type { LocalResult, LocalSearchResponse } from "../browser/types.ts";
import { useMode } from "../fjordranger/hooks/useMode.ts";
import { go, useTitle } from "./usePage.ts";

// fjord://search?q=… — Fjord Ranger's own search of what's on this computer
export default function SearchPage() {
  const query = new URLSearchParams(window.location.search).get("q")?.trim() ?? "";
  const [response, setResponse] = useState<LocalSearchResponse | null>(null);
  const { mode } = useMode();
  const { bookmarks, isBookmarked, toggleBookmark } = useBookmarks();
  const [provider, setProvider] = useState("the web search");
  useTitle(query || "search");

  // the provider chosen in settings, by name
  useEffect(() => {
    window.electron?.searchSettings?.get().then((s) => {
      const label = s.engine === "custom" ? "your search engine" : s.engines.find((e) => e.id === s.engine)?.label;
      if (label) setProvider(label);
    });
  }, []);

  useEffect(() => {
    let alive = true;
    const search = window.electron?.localSearch;
    if (!search || !query) {
      setResponse({ results: [], elapsedMs: 0, online: navigator.onLine });
      return;
    }
    search(query).then((r) => alive && setResponse(r));
    return () => {
      alive = false;
    };
  }, [query]);

  function open(result: LocalResult) {
    if (result.packId) go(`fjord://packs/${result.packId}`);
    else if (result.itemId) window.electron?.library?.open(result.itemId);
    else if (result.type === "history") dispatchSearch(result.query ?? result.title, "web");
    else if (result.url) go(result.url);
  }

  return (
    <SearchView
      query={query}
      response={response}
      mode={mode}
      bookmarks={bookmarks}
      isBookmarked={isBookmarked}
      onToggleBookmark={toggleBookmark}
      onOpen={open}
      onOpenUrl={go}
      onSearchWeb={() => dispatchSearch(query, "web")}
      provider={provider}
    />
  );
}
