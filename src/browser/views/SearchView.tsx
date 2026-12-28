import { useState } from "react";
import { Loader2 } from "lucide-react";
import BookmarksPanel from "../components/BookmarksPanel.tsx";
import ResultsList from "../components/ResultsList.tsx";
import type { Bookmark, LocalResult, LocalSearchResponse } from "../types.ts";
import type { Mode } from "../../fjordranger/modes.ts";

interface SearchViewProps {
  query: string;
  response: LocalSearchResponse | null;
  mode: Mode;
  bookmarks: Bookmark[];
  isBookmarked: (url: string) => boolean;
  onToggleBookmark: (bookmark: Bookmark) => void;
  onOpen: (result: LocalResult) => void;
  onOpenUrl: (url: string) => void;
  onSearchWeb: () => void;
  /** the web search provider's name, as chosen in settings */
  provider: string;
}

// fjord://search: what's on this computer (saved pages, documents, notes, bookmarks, history)
export default function SearchView({
  query,
  response,
  mode,
  bookmarks,
  isBookmarked,
  onToggleBookmark,
  onOpen,
  onOpenUrl,
  onSearchWeb,
  provider,
}: SearchViewProps) {
  const [bookmarksOpen, setBookmarksOpen] = useState(false);
  const military = mode === "military";
  const results = response?.results ?? [];
  const online = response?.online ?? navigator.onLine;

  const scopeButton = (label: string, active: boolean, onClick?: () => void) => (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      disabled={active || (!onClick && !active)}
      className={
        active
          ? "rounded-full bg-slate-100 px-3 py-1.5 text-sm text-slate-700 dark:bg-slate-800 dark:text-slate-100"
          : "rounded-full px-3 py-1.5 text-sm text-slate-500 transition-colors duration-150 hover:text-(--accent) disabled:opacity-40 dark:text-slate-400"
      }
    >
      {label}
    </button>
  );

  return (
    <main className="flex flex-1 flex-col items-center bg-white dark:bg-slate-900">
      <div className="flex w-full max-w-2xl items-center justify-between gap-4 px-4 pt-4">
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="where to search">
          {scopeButton("on this device", true)}
          {query && scopeButton(online ? `web, with ${provider}` : "web (offline)", false, online ? onSearchWeb : undefined)}
          <a href="fjord://settings" className="px-2 text-xs text-slate-400 transition-colors duration-150 hover:text-(--accent) dark:text-slate-500">
            change search engine
          </a>
        </div>
        {!military && (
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
        )}
      </div>
      {bookmarksOpen && !military && <BookmarksPanel bookmarks={bookmarks} onOpen={onOpenUrl} onRemove={onToggleBookmark} />}

      {!response && (
        <p className="flex items-center gap-2 pt-10 text-slate-500 dark:text-slate-400">
          <Loader2 size={16} className="animate-spin" />
          searching
        </p>
      )}
      {query && (
        <h1 className="w-full max-w-2xl break-words px-4 pt-8 font-serif text-3xl text-slate-900 dark:text-slate-100">{query}</h1>
      )}
      {response && results.length > 0 && (
        <p className="w-full max-w-2xl px-4 pt-1 text-sm text-slate-500 dark:text-slate-400">
          {results.length} {results.length === 1 ? "result" : "results"} on this device
          {!online && ", you're offline"}
        </p>
      )}
      {response && !query && (
        <div className="flex max-w-md flex-col items-center gap-2 px-4 pt-16 text-center text-slate-500 dark:text-slate-400">
          <p>type in the address bar to search your saved pages, documents, notes, maps, bookmarks and history.</p>
          <p className="text-sm">it all stays on this computer.</p>
        </div>
      )}
      {response && query && results.length === 0 && (
        <div className="flex flex-col items-center gap-3 pt-10 text-center text-slate-500 dark:text-slate-400">
          <p>nothing on this device matches "{query}"</p>
          {online ? (
            <button type="button" onClick={onSearchWeb} className="text-(--accent) hover:underline">
              search the web with {provider} instead
            </button>
          ) : (
            <p className="text-sm">you're offline, so the web isn't available right now</p>
          )}
        </div>
      )}
      <ResultsList
        results={results}
        isBookmarked={isBookmarked}
        onToggleBookmark={(result) => onToggleBookmark({ title: result.title, url: result.url, description: "" })}
        onOpen={onOpen}
        showBookmark={!military}
      />
    </main>
  );
}
