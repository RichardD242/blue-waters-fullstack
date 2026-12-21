import { useState } from "react";
import SearchView from "../browser/views/SearchView.tsx";
import { useBookmarks } from "../browser/hooks/useBookmarks.ts";
import type { SearchState } from "../browser/types.ts";
import { useMode } from "../fjordranger/hooks/useMode.ts";
import { go, useTitle } from "./usePage.ts";

// fjord://search?q=…
export default function SearchPage() {
  const query = new URLSearchParams(window.location.search).get("q")?.trim() ?? "";
  const [search, setSearch] = useState<SearchState>({ id: "page", query, results: null, elapsedMs: 0 });
  const { mode } = useMode();
  const { bookmarks, isBookmarked, toggleBookmark } = useBookmarks();
  useTitle(query || "search");

  return (
    <SearchView
      tab={search}
      mode={mode}
      bookmarks={bookmarks}
      isBookmarked={isBookmarked}
      onToggleBookmark={toggleBookmark}
      onResults={(_tab, results, elapsedMs) => setSearch((current) => ({ ...current, results, elapsedMs }))}
      onOpen={go}
      onOpenOffline={() => go("fjord://offline")}
    />
  );
}
