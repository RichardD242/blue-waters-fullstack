import { useState } from "react";
import { Pencil, Star, Trash2 } from "lucide-react";
import type { Bookmark } from "../types.ts";

interface BookmarksViewProps {
  bookmarks: Bookmark[];
  canEdit: boolean;
  onOpen: (url: string) => void;
  onRemove: (bookmark: Bookmark) => void;
  onUpdate: (url: string, patch: { title: string; folder: string }) => void;
  onImport: () => void;
  onExport: () => void;
  notice: string;
}

const secondary =
  "rounded-full border border-slate-200 px-4 py-2 text-sm text-slate-600 transition-colors duration-150 hover:border-(--accent) hover:text-(--accent) dark:border-slate-700 dark:text-slate-300";
const input =
  "w-full rounded-full border border-slate-200 bg-white px-4 py-1.5 text-sm text-slate-700 outline-none focus:border-(--accent) dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";

// fjord://bookmarks
export default function BookmarksView({ bookmarks, canEdit, onOpen, onRemove, onUpdate, onImport, onExport, notice }: BookmarksViewProps) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState({ title: "", folder: "" });
  const [confirm, setConfirm] = useState<string | null>(null);

  const folders = [...new Set(bookmarks.map((b) => b.folder ?? ""))].sort((a, b) => (a === "" ? -1 : b === "" ? 1 : a.localeCompare(b)));

  return (
    <main className="flex flex-1 flex-col items-center gap-8 bg-white px-4 py-16 dark:bg-slate-900">
      <div className="flex flex-col items-center gap-2 text-center">
        <Star size={22} className="text-(--accent)" />
        <p className="text-lg text-slate-600 dark:text-slate-300">bookmarks</p>
        {canEdit && (
          <div className="flex gap-2 pt-2">
            <button type="button" onClick={onImport} className={secondary}>
              import
            </button>
            <button type="button" onClick={onExport} disabled={bookmarks.length === 0} className={`${secondary} disabled:opacity-40`}>
              export
            </button>
          </div>
        )}
        {notice && <p className="text-sm text-slate-500 dark:text-slate-400">{notice}</p>}
      </div>

      {!canEdit ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">private mode keeps no bookmarks</p>
      ) : bookmarks.length === 0 ? (
        <p className="max-w-sm text-center text-sm text-slate-500 dark:text-slate-400">
          nothing saved yet. press the star next to the address bar, or import bookmarks from another browser
        </p>
      ) : (
        <div className="w-full max-w-2xl space-y-6">
          {folders.map((folder) => (
            <section key={folder || "none"}>
              {folder && <h2 className="px-3 pb-1 text-sm font-medium text-slate-500 dark:text-slate-400">{folder}</h2>}
              <ul className="space-y-1">
                {bookmarks
                  .filter((b) => (b.folder ?? "") === folder)
                  .map((bookmark) => (
                    <li
                      key={bookmark.url}
                      className="flex items-start justify-between gap-4 rounded-2xl px-3 py-3 transition-colors duration-150 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      {editing === bookmark.url ? (
                        <form
                          className="flex w-full flex-wrap items-center gap-2"
                          onSubmit={(event) => {
                            event.preventDefault();
                            onUpdate(bookmark.url, draft);
                            setEditing(null);
                          }}
                        >
                          <input autoFocus aria-label="title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} className={`${input} flex-[2]`} />
                          <input aria-label="folder" placeholder="folder" value={draft.folder} onChange={(e) => setDraft({ ...draft, folder: e.target.value })} className={`${input} flex-1`} />
                          <button type="submit" className="text-sm text-(--accent) hover:underline">
                            save
                          </button>
                          <button type="button" onClick={() => setEditing(null)} className="text-sm text-slate-500 hover:underline dark:text-slate-400">
                            cancel
                          </button>
                        </form>
                      ) : (
                        <>
                          <div className="min-w-0">
                            <a
                              href={bookmark.url}
                              onClick={(event) => {
                                event.preventDefault();
                                onOpen(bookmark.url);
                              }}
                              className="text-lg text-(--accent) hover:underline"
                            >
                              {bookmark.title}
                            </a>
                            <p className="truncate text-sm text-slate-500 dark:text-slate-400">{bookmark.url}</p>
                          </div>
                          {confirm === bookmark.url ? (
                            <span className="flex shrink-0 items-center gap-3 text-sm">
                              <button type="button" onClick={() => onRemove(bookmark)} className="text-red-500 hover:underline">
                                remove
                              </button>
                              <button type="button" onClick={() => setConfirm(null)} className="text-slate-500 hover:underline dark:text-slate-400">
                                keep
                              </button>
                            </span>
                          ) : (
                            <span className="flex shrink-0 items-center gap-3">
                              <button
                                type="button"
                                aria-label="edit bookmark"
                                onClick={() => {
                                  setDraft({ title: bookmark.title, folder: bookmark.folder ?? "" });
                                  setEditing(bookmark.url);
                                }}
                                className="text-slate-400 transition-colors duration-150 hover:text-(--accent) dark:text-slate-500"
                              >
                                <Pencil size={16} />
                              </button>
                              <button
                                type="button"
                                aria-label="remove bookmark"
                                onClick={() => setConfirm(bookmark.url)}
                                className="text-slate-400 transition-colors duration-150 hover:text-red-500 dark:text-slate-500"
                              >
                                <Trash2 size={16} />
                              </button>
                            </span>
                          )}
                        </>
                      )}
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </main>
  );
}
