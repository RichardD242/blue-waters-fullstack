import { Trash2 } from "lucide-react";

interface HistoryViewProps {
  history: string[];
  clearHistory: () => void;
  onSearch: (query: string) => void;
}

export default function HistoryView({ history, clearHistory, onSearch }: HistoryViewProps) {
  function handleClear() {
    if (window.confirm("delete all search history?")) {
      clearHistory();
    }
  }

  return (
    <main className="flex flex-1 flex-col items-center gap-10 bg-white px-4 py-16 dark:bg-slate-900">
      <button
        type="button"
        onClick={handleClear}
        className="flex items-center gap-2 rounded-full bg-red-600 px-10 py-4 text-lg font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-red-700"
      >
        <Trash2 size={20} />
        delete history
      </button>
      {history.length === 0 ? (
        <p className="text-sm text-slate-400 dark:text-slate-500">nothing searched yet</p>
      ) : (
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
    </main>
  );
}
