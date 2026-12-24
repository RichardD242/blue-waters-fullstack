import { useEffect, useState } from "react";
import { Search, Trash2, WifiOff } from "lucide-react";
import type { LibraryItem } from "../types.ts";

interface OfflineViewProps {
  onOpen: (page: LibraryItem) => void;
}

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// offroad mode: pages saved to this computer, readable without internet
export default function OfflineView({ onOpen }: OfflineViewProps) {
  const [pages, setPages] = useState<LibraryItem[] | null>(null);
  const [filter, setFilter] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);

  useEffect(() => {
    window.electron?.library?.list().then(setPages);
  }, []);

  async function handleRemove(id: string) {
    await window.electron?.library?.remove(id);
    setConfirmId(null);
    setPages((current) => (current ?? []).filter((page) => page.id !== id));
  }

  const needle = filter.trim().toLowerCase();
  const shown = (pages ?? []).filter(
    (page) => !needle || page.title.toLowerCase().includes(needle) || page.sourceUrl.toLowerCase().includes(needle),
  );

  return (
    <main className="flex flex-1 flex-col items-center gap-8 bg-white px-4 py-16 dark:bg-slate-900">
      <div className="flex flex-col items-center gap-2 text-center">
        <WifiOff size={22} className="text-(--accent)" />
        <p className="text-lg text-slate-600 dark:text-slate-300">offline pages</p>
        <p className="text-sm text-slate-400 dark:text-slate-500">saved on this computer, they open without internet</p>
      </div>

      {pages && pages.length > 0 && (
        <div className="relative w-full max-w-md">
          <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-300 dark:text-slate-500" />
          <input
            type="text"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="find a saved page"
            className="w-full rounded-full border border-slate-200 bg-white py-2.5 pl-10 pr-5 text-sm text-slate-700 outline-none focus:border-(--accent) focus:ring-4 focus:ring-(--accent)/10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>
      )}

      {pages === null ? null : pages.length === 0 ? (
        <p className="max-w-sm text-center text-sm text-slate-400 dark:text-slate-500">
          nothing saved yet, open any page and press the download button next to the address bar
        </p>
      ) : (
        <ul className="w-full max-w-2xl space-y-1">
          {shown.map((page) => (
            <li
              key={page.id}
              className="flex items-start justify-between gap-4 rounded-2xl px-3 py-3 transition-colors duration-150 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <div className="min-w-0">
                <button type="button" onClick={() => onOpen(page)} className="text-left text-lg text-(--accent) hover:underline">
                  {page.title}
                </button>
                <p className="truncate text-sm text-slate-400 dark:text-slate-500">
                  {page.sourceUrl} · {formatSize(page.size)} · {new Date(page.savedAt).toLocaleDateString()}
                </p>
              </div>
              {confirmId === page.id ? (
                <span className="flex shrink-0 items-center gap-3 text-sm">
                  <button type="button" onClick={() => handleRemove(page.id)} className="text-red-500 hover:underline">
                    delete
                  </button>
                  <button type="button" onClick={() => setConfirmId(null)} className="text-slate-400 hover:underline">
                    keep
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmId(page.id)}
                  aria-label="delete offline page"
                  className="shrink-0 text-slate-300 transition-colors duration-150 hover:text-red-500 dark:text-slate-600"
                >
                  <Trash2 size={16} />
                </button>
              )}
            </li>
          ))}
          {shown.length === 0 && <p className="text-center text-sm text-slate-400">no saved page matches "{filter}"</p>}
        </ul>
      )}
    </main>
  );
}
