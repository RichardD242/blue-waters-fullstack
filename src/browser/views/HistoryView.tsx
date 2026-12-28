import { Trash2, X } from "lucide-react";

interface HistoryViewProps {
  history: string[];
  visits?: { url: string; title: string; time: number }[];
  clearHistory: () => void;
  onSearch: (query: string) => void;
  onOpen?: (url: string) => void;
  onRemoveVisit?: (url: string) => void;
}

function host(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export default function HistoryView({ history, visits = [], clearHistory, onSearch, onOpen, onRemoveVisit }: HistoryViewProps) {
  function handleClear() {
    if (window.confirm("delete all history? searches and visited pages are removed")) {
      clearHistory();
    }
  }

  return (
    <main className="flex flex-1 flex-col items-center gap-10 bg-white px-4 py-16 dark:bg-slate-900">
      {(history.length > 0 || visits.length > 0) && <button
        type="button"
        onClick={handleClear}
        className="flex items-center gap-2 rounded-full bg-red-600 px-10 py-4 text-lg font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-red-700"
      >
        <Trash2 size={20} />
        delete history
      </button>}
      {history.length === 0 && visits.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">nothing here yet. searches and visited pages show up here, private ones never do</p>
      ) : (
        <div className="flex w-full max-w-2xl flex-col items-center gap-10">
          {history.length > 0 && (
            <ul className="w-full max-w-md space-y-5">
              {history.map((entry) => (
                <li key={entry}>
                  <button type="button" onClick={() => onSearch(entry)} className="text-lg text-(--accent) hover:underline">
                    {entry}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {visits.length > 0 && (
            <section className="w-full">
              <h2 className="px-3 pb-2 text-sm font-medium text-slate-500 dark:text-slate-400">pages you visited</h2>
              <ul className="space-y-1">
                {visits.map((visit) => (
                  <li
                    key={visit.url}
                    className="group flex items-center justify-between gap-4 rounded-2xl px-3 py-2.5 transition-colors duration-150 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <a
                      href={visit.url}
                      onClick={(event) => {
                        event.preventDefault();
                        onOpen?.(visit.url);
                      }}
                      className="min-w-0 flex-1"
                    >
                      <span className="block truncate text-slate-700 group-hover:text-(--accent) dark:text-slate-200">{visit.title || visit.url}</span>
                      <span className="block truncate text-sm text-slate-500 dark:text-slate-400">
                        {host(visit.url)} &nbsp; {new Date(visit.time).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </a>
                    {onRemoveVisit && (
                      <button
                        type="button"
                        aria-label="remove from history"
                        onClick={() => onRemoveVisit(visit.url)}
                        className="shrink-0 text-slate-400 opacity-0 transition-opacity duration-150 hover:text-red-500 focus:opacity-100 group-hover:opacity-100 dark:text-slate-600"
                      >
                        <X size={16} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </main>
  );
}
