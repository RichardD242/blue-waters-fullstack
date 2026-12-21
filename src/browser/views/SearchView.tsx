import { useEffect, useState } from "react";
import { Loader2, WifiOff } from "lucide-react";
import BookmarksPanel from "../components/BookmarksPanel.tsx";
import ResultsList from "../components/ResultsList.tsx";
import type { Bookmark, SearchResult, SearchState } from "../types.ts";
import type { Mode } from "../../fjordranger/modes.ts";
import type { SearchStatus } from "../../electron.d.ts";

interface SearchViewProps {
  tab: SearchState;
  mode: Mode;
  bookmarks: Bookmark[];
  isBookmarked: (url: string) => boolean;
  onToggleBookmark: (result: SearchResult) => void;
  onResults: (tab: SearchState, results: SearchResult[], elapsedMs: number) => void;
  onOpen: (url: string) => void;
  onOpenOffline: () => void;
}

type Status = "idle" | "loading" | "desktop-only" | Exclude<SearchStatus, "ok">;

const DEFAULT_MESSAGES: Partial<Record<Status, string>> = {
  error: "something went wrong with the search, try again",
  "not-configured": "choose a results source in settings → search",
  "rate-limited": "too many searches right now, wait a moment and try again",
  "desktop-only": "search results need the desktop app",
};

export default function SearchView({
  tab,
  mode,
  bookmarks,
  isBookmarked,
  onToggleBookmark,
  onResults,
  onOpen,
  onOpenOffline,
}: SearchViewProps) {
  const [status, setStatus] = useState<Status>(tab.results ? "idle" : "loading");
  const [message, setMessage] = useState("");
  const [setupHint, setSetupHint] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [bookmarksOpen, setBookmarksOpen] = useState(false);
  const military = mode === "military";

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
      setStatus("offline");
      return;
    }

    setStatus("loading");
    setMessage("");
    const startedAt = performance.now();
    let cancelled = false;

    // military mode: the search is never cached
    searchFn(tab.query, { cache: !military }).then((response) => {
      if (cancelled) return;
      if (response.status === "ok") {
        onResults(tab, response.results, performance.now() - startedAt);
        setStatus("idle");
      } else {
        setMessage(response.message ?? "");
        setSetupHint(Boolean(response.setupHint));
        setStatus(response.status);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [tab.id, tab.query, tab.results, attempt]);

  const results = tab.results ?? [];
  const problem = message || DEFAULT_MESSAGES[status];
  const retry = (
    <button type="button" onClick={() => setAttempt((n) => n + 1)} className="text-(--accent) hover:underline">
      try again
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
      {status === "error" && setupHint && (
        <p className="max-w-md pt-10 text-center text-slate-400 dark:text-slate-500">
          set up search first: start your searxng server (see searxng/README.md) or pick a results source in{" "}
          <button type="button" onClick={() => onOpen("fjord://settings")} className="text-(--accent) hover:underline">
            settings
          </button>
          <br />
          {retry}
        </p>
      )}
      {((status === "error" && !setupHint) || status === "rate-limited") && (
        <p className="pt-10 text-center text-slate-400 dark:text-slate-500">
          {problem}
          <br />
          {retry}
        </p>
      )}
      {(status === "not-configured" || status === "desktop-only") && (
        <p className="pt-10 text-center text-slate-400 dark:text-slate-500">{problem}</p>
      )}
      {status === "offline" && (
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
