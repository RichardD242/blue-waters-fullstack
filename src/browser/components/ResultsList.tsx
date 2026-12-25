import { useState } from "react";
import { Check, Copy, Star, WifiOff } from "lucide-react";
import type { LocalResult } from "../types.ts";

interface ResultsListProps {
  results: LocalResult[];
  isBookmarked: (url: string) => boolean;
  onToggleBookmark: (result: LocalResult) => void;
  onOpen: (result: LocalResult) => void;
  showBookmark?: boolean;
}

const KIND_LABEL: Record<LocalResult["type"], string> = {
  page: "saved page",
  pdf: "pdf",
  document: "document",
  note: "note",
  route: "route",
  map: "map",
  image: "image",
  history: "past search",
  visit: "visited page",
  bookmark: "bookmark",
  pack: "trip pack",
};

function host(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function date(time?: number): string {
  if (!time) return "";
  return new Date(time).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/** the index marks matches with \u0002 … \u0003 */
function Snippet({ text }: { text: string }) {
  const parts = text.split(/(\u0002[^\u0003]*\u0003)/g).filter(Boolean);
  return (
    <p className="mt-1 text-slate-500 dark:text-slate-400">
      {parts.map((part, i) =>
        part.startsWith("\u0002") ? (
          <span key={i} className="font-medium text-slate-700 dark:text-slate-200">
            {part.slice(1, -1)}
          </span>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </p>
  );
}

// results from this computer, in the same layout as the results list always had
export default function ResultsList({ results, isBookmarked, onToggleBookmark, onOpen, showBookmark = true }: ResultsListProps) {
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  if (results.length === 0) return null;

  async function handleCopy(url: string) {
    await navigator.clipboard.writeText(url);
    setCopiedUrl(url);
    setTimeout(() => setCopiedUrl((current) => (current === url ? null : current)), 1500);
  }

  // arrow keys move between results (and home / end to the first and last)
  function onKeyDown(event: React.KeyboardEvent<HTMLUListElement>) {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const links = [...event.currentTarget.querySelectorAll<HTMLAnchorElement>("a[data-result]")];
    if (links.length === 0) return;
    event.preventDefault();
    const at = links.indexOf(document.activeElement as HTMLAnchorElement);
    const next =
      event.key === "Home" ? 0 : event.key === "End" ? links.length - 1 : event.key === "ArrowDown" ? Math.min(links.length - 1, at + 1) : Math.max(0, at - 1);
    links[next].focus();
    links[next].scrollIntoView({ block: "nearest" });
  }

  return (
    <ul className="w-full max-w-2xl space-y-2 px-4 py-8" onKeyDown={onKeyDown}>
      {results.map((result) => {
        const web = /^https?:/i.test(result.url);
        return (
          <li
            key={result.id}
            className="flex items-start justify-between gap-4 rounded-2xl px-3 py-3 transition-colors duration-150 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-x-3 text-sm text-slate-500 dark:text-slate-400">
                <span>{KIND_LABEL[result.type]}</span>
                {web && <span className="truncate">{host(result.url)}</span>}
                {result.savedAt ? <span>{date(result.savedAt)}</span> : null}
              </p>
              <a
                href={web ? result.url : "#"}
                data-result
                onClick={(event) => {
                  event.preventDefault();
                  onOpen(result);
                }}
                className="rounded-sm text-lg text-(--accent) outline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-(--accent)"
              >
                {result.title}
              </a>
              {result.snippet.trim() && <Snippet text={result.snippet} />}
              <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-400 dark:text-slate-500">
                {result.available ? (
                  <>
                    <WifiOff size={12} /> available offline
                  </>
                ) : result.type === "history" ? (
                  "searches the web again"
                ) : (
                  "needs a connection"
                )}
              </p>
            </div>
            {web && (
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy(result.url)}
                  aria-label="copy link"
                  className="text-slate-300 transition-colors duration-150 hover:text-(--accent) dark:text-slate-600"
                >
                  {copiedUrl === result.url ? <Check size={18} /> : <Copy size={18} />}
                </button>
                {showBookmark && (
                  <button
                    type="button"
                    onClick={() => onToggleBookmark(result)}
                    aria-label={isBookmarked(result.url) ? "remove bookmark" : "save bookmark"}
                    className={
                      isBookmarked(result.url)
                        ? "text-(--accent) transition-colors duration-150"
                        : "text-slate-300 transition-colors duration-150 hover:text-(--accent) dark:text-slate-600"
                    }
                  >
                    <Star size={20} fill={isBookmarked(result.url) ? "currentColor" : "none"} />
                  </button>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
