import { useEffect, useState } from "react";
import { Loader2, WifiOff } from "lucide-react";
import BookmarksPanel from "../components/BookmarksPanel.tsx";
import ResultsList from "../components/ResultsList.tsx";
import { SEARCH_ENGINES, searchUrl } from "../utils/url.ts";
import type { SearchEngine } from "../utils/url.ts";
import type { Bookmark, SearchResult, Tab } from "../types.ts";
import type { Mode } from "../../fjordranger/modes.ts";

interface SearchViewProps {
  tab: Tab;
  mode: Mode;
  engine: SearchEngine;
  bookmarks: Bookmark[];
  isBookmarked: (url: string) => boolean;
  onToggleBookmark: (result: SearchResult) => void;
  onResults: (tab: Tab, results: SearchResult[], elapsedMs: number) => void;
  onOpen: (url: string) => void;
  onOpenOffline: () => void;
}

type Status = "idle" | "loading" | "error" | "no-internet" | "desktop-only";

export default function SearchView({
  tab,
  mode,
  engine,
  bookmarks,
  isBookmarked,
  onToggleBookmark,
  onResults,
  onOpen,
  onOpenOffline,
}: SearchViewProps) {
  const [status, setStatus] = useState<Status>(tab.results ? "idle" : "loading");
  const [bookmarksOpen, setBookmarksOpen] = useState(false);
  const military = mode === "military";
  const openOnEngine = () => onOpen(searchUrl(tab.query, engine));

  useEffect(() => {
    if (tab.results !== null) {
      setStatus("idle");
      return;
    }

    const searchFn = window.electron?.search;
    if (!searchFn) {
      setStatus("desktop-only");
      return;
    }
    if (!navigator.onLine) {
      setStatus("no-internet");
      return;
    }

    setStatus("loading");
    const startedAt = performance.now();
    let cancelled = false;

    // military mode: the search is never cached
    searchFn(tab.query, { cache: !military }).then((response) => {
      if (cancelled) return;
      if (response.status === "ok") {
        onResults(tab, response.results, performance.now() - startedAt);
        setStatus("idle");
      } else if (response.status === "blocked") {
        // duckduckgo wants a bot check: just show the search engine's own results page instead
        openOnEngine();
      } else {
        setStatus(navigator.onLine ? "error" : "no-internet");
      }
    });

    return () => {
      cancelled = true;
    };
  }, [tab.id, tab.query, tab.results]);

  const results = tab.results ?? [];
  const engineButton = (
    <button type="button" onClick={openOnEngine} className="text-(--accent) hover:underline">
      open this search on {SEARCH_ENGINES[engine].label}
    </button>
  );

  return (
    <main className="flex flex-1 flex-col items-center bg-white dark:bg-slate-900">
      {!military && (
        <div className="flex w-full max-w-2xl items-center justify-end px-4 pt-4">
          <button
            type="button"
            onClick={() => setBookmarksOpen((open) => !open)}
            className={
              bookmarksOpen
                ? "rounded-full bg-(--accent) px-4 py-2 text-sm text-(--accent-contrast)"
                : "rounded-full border border-slate-200 px-4 py-2 text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400"
            }
          >
            saved {bookmarks.length > 0 && `(${bookmarks.length})`}
          </button>
        </div>
      )}
      {bookmarksOpen && !military && <BookmarksPanel bookmarks={bookmarks} onOpen={onOpen} onRemove={onToggleBookmark} />}
      {status === "loading" && (
        <p className="flex items-center gap-2 pt-10 text-slate-400 dark:text-slate-500">
          <Loader2 size={16} className="animate-spin" />
          searching
        </p>
      )}
      {status === "error" && (
        <p className="pt-10 text-center text-slate-400 dark:text-slate-500">
          couldn't reach the search, try again
          <br />
          or {engineButton}
        </p>
      )}
      {status === "no-internet" && (
        <div className="flex flex-col items-center gap-3 pt-10 text-center text-slate-400 dark:text-slate-500">
          <WifiOff size={22} />
          <p>you're offline, searching needs an internet connection</p>
          {mode === "offroad" && (
            <button type="button" onClick={onOpenOffline} className="text-(--accent) hover:underline">
              open your offline pages
            </button>
          )}
        </div>
      )}
      {status === "desktop-only" && (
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
      <ResultsList
        results={results}
        isBookmarked={isBookmarked}
        onToggleBookmark={onToggleBookmark}
        onOpen={onOpen}
        showFavicons={!military}
        showBookmark={!military}
      />
    </main>
  );
}
