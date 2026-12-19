import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import BookmarksPanel from "../components/BookmarksPanel.tsx";
import ResultsList from "../components/ResultsList.tsx";
import { SEARCH_ENGINES, searchUrl } from "../utils/url.ts";
import type { SearchEngine } from "../utils/url.ts";
import type { Bookmark, SearchResult, Tab } from "../types.ts";

interface SearchViewProps {
  tab: Tab;
  engine: SearchEngine;
  bookmarks: Bookmark[];
  isBookmarked: (url: string) => boolean;
  onToggleBookmark: (result: SearchResult) => void;
  onResults: (tab: Tab, results: SearchResult[], elapsedMs: number) => void;
  onOpen: (url: string) => void;
}

type Status = "idle" | "loading" | "error" | "blocked" | "offline";

export default function SearchView({
  tab,
  engine,
  bookmarks,
  isBookmarked,
  onToggleBookmark,
  onResults,
  onOpen,
}: SearchViewProps) {
  const [status, setStatus] = useState<Status>(tab.results ? "idle" : "loading");
  const [bookmarksOpen, setBookmarksOpen] = useState(false);

  useEffect(() => {
    if (tab.results !== null) {
      setStatus("idle");
      return;
    }

    const searchFn = window.electron?.search;
    if (!searchFn) {
      setStatus("offline");
      return;
    }

    setStatus("loading");
    const startedAt = performance.now();
    let cancelled = false;

    searchFn(tab.query).then((response) => {
      if (cancelled) return;
      if (response.status === "ok") {
        onResults(tab, response.results, performance.now() - startedAt);
        setStatus("idle");
      } else {
        setStatus(response.status);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [tab.id, tab.query, tab.results]);

  const results = tab.results ?? [];
  const engineName = SEARCH_ENGINES[engine].label;
  const openOnEngine = () => onOpen(searchUrl(tab.query, engine));
  const engineButton = (
    <button type="button" onClick={openOnEngine} className="text-[#2a3ce4] hover:underline">
      open this search on {engineName}
    </button>
  );

  return (
    <main className="flex flex-1 flex-col items-center bg-white dark:bg-slate-900">
      <div className="flex w-full max-w-2xl items-center justify-end px-4 pt-4">
        <button
          type="button"
          onClick={() => setBookmarksOpen((open) => !open)}
          className={
            bookmarksOpen
              ? "rounded-full bg-[#2a3ce4] px-4 py-2 text-sm text-white"
              : "rounded-full border border-slate-200 px-4 py-2 text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400"
          }
        >
          saved {bookmarks.length > 0 && `(${bookmarks.length})`}
        </button>
      </div>
      {bookmarksOpen && <BookmarksPanel bookmarks={bookmarks} onOpen={onOpen} onRemove={onToggleBookmark} />}
      {status === "loading" && (
        <p className="flex items-center gap-2 pt-10 text-slate-400 dark:text-slate-500">
          <Loader2 size={16} className="animate-spin" />
          searching
        </p>
      )}
      {status === "error" && (
        <p className="pt-10 text-center text-slate-400 dark:text-slate-500">
          couldn't reach the search, check your internet and try again
          <br />
          or {engineButton}
        </p>
      )}
      {status === "blocked" && (
        <p className="pt-10 text-center text-slate-400 dark:text-slate-500">
          the search needs a short break, try again in a few minutes
          <br />
          or {engineButton}
        </p>
      )}
      {status === "offline" && (
        <p className="pt-10 text-center text-slate-400 dark:text-slate-500">
          search results need the desktop app, {engineButton}
        </p>
      )}
      {status === "idle" && results.length > 0 && (
        <p className="w-full max-w-2xl px-4 pt-6 text-sm text-slate-400 dark:text-slate-500">
          about {results.length} results ({(tab.elapsedMs / 1000).toFixed(2)} seconds)
        </p>
      )}
      {status === "idle" && results.length === 0 && (
        <p className="pt-10 text-slate-400 dark:text-slate-500">no results found for "{tab.query}"</p>
      )}
      <ResultsList results={results} isBookmarked={isBookmarked} onToggleBookmark={onToggleBookmark} onOpen={onOpen} />
    </main>
  );
}
