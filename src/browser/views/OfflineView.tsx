import { useEffect, useMemo, useState } from "react";
import { FilePlus2, NotebookPen, Pencil, RefreshCw, Search, Trash2, WifiOff } from "lucide-react";
import type { LibraryItem, LibraryKind } from "../types.ts";

interface OfflineViewProps {
  onOpen: (item: LibraryItem) => void;
}

/** what the search can do with a pdf's text (read on this computer, the file itself is never changed) */
function pdfStatus(item: LibraryItem): { label: string; detail: string } | null {
  const meta = (item.meta ?? {}) as { text?: string; pages?: number };
  const pages = meta.pages ? (meta.pages === 1 ? "1 page" : `${meta.pages} pages`) : "";
  switch (meta.text) {
    case "indexing":
      return { label: "reading the text", detail: "the text is being read so you can search it" };
    case "indexed":
      return { label: pages ? `${pages}, searchable` : "searchable", detail: "the text of this pdf can be searched on this computer" };
    case "scanned":
      return { label: "scanned, text not searchable", detail: "the pages are pictures; only the title can be searched. fjord ranger doesn't send files anywhere to read them" };
    case "protected":
      return { label: "protected, text not searchable", detail: "this pdf needs a password, so its text can't be read; only the title can be searched" };
    case "unreadable":
      return { label: "text couldn't be read", detail: "the file opens, but its text couldn't be read; only the title can be searched" };
    default:
      return null;
  }
}

const KIND_LABEL: Record<LibraryKind, string> = {
  page: "saved page",
  pdf: "pdf",
  document: "document",
  note: "note",
  route: "route",
  map: "map",
  image: "image",
};
const FILTERS: { id: LibraryKind | "all"; label: string }[] = [
  { id: "all", label: "everything" },
  { id: "page", label: "pages" },
  { id: "pdf", label: "pdfs" },
  { id: "document", label: "documents" },
  { id: "note", label: "notes" },
  { id: "route", label: "routes" },
  { id: "map", label: "maps" },
  { id: "image", label: "images" },
];
type Sort = "newest" | "name" | "size";

function formatSize(bytes: number): string {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function host(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

const input =
  "rounded-full border border-slate-200 bg-white px-4 py-1.5 text-sm text-slate-700 outline-none focus:border-(--accent) dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";
const secondary =
  "flex items-center gap-2 rounded-full border border-slate-200 px-4 py-2 text-sm text-slate-600 transition-colors duration-150 hover:border-(--accent) hover:text-(--accent) dark:border-slate-700 dark:text-slate-300";

// fjord://offline: everything saved on this computer, readable without internet
export default function OfflineView({ onOpen }: OfflineViewProps) {
  const library = window.electron?.library;
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [filter, setFilter] = useState("");
  const [kind, setKind] = useState<LibraryKind | "all">("all");
  const [sort, setSort] = useState<Sort>("newest");
  const [textMatches, setTextMatches] = useState<Map<string, string> | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState({ title: "", tags: "" });
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!library) return;
    const load = () => library.list().then(setItems);
    load();
    return library.onChanged((change) => change.kind === "library" && load());
  }, [library]);

  // full-text matches from the local index, so the search finds words inside saved pages too
  useEffect(() => {
    const query = filter.trim();
    if (!query || !library) {
      setTextMatches(null);
      return;
    }
    let alive = true;
    const timer = setTimeout(() => {
      library.search(query).then((rows) => alive && setTextMatches(new Map(rows.map((r) => [r.itemId, r.snippet]))));
    }, 120);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [filter, library]);

  const shown = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    const list = (items ?? []).filter((item) => {
      if (kind !== "all" && item.kind !== kind) return false;
      if (!needle) return true;
      return (
        item.title.toLowerCase().includes(needle) ||
        item.sourceUrl.toLowerCase().includes(needle) ||
        item.tags.some((t) => t.includes(needle)) ||
        Boolean(textMatches?.has(item.id))
      );
    });
    return list.sort((a, b) =>
      sort === "name" ? a.title.localeCompare(b.title) : sort === "size" ? b.size - a.size : Date.parse(b.savedAt) - Date.parse(a.savedAt),
    );
  }, [items, filter, kind, sort, textMatches]);

  async function handleRemove(id: string) {
    await library?.remove(id);
    setConfirmId(null);
  }

  async function handleRefresh(item: LibraryItem) {
    setBusy(item.id);
    setNotice("");
    const result = await library?.refresh(item.id);
    setBusy(null);
    setNotice(result?.ok ? `updated "${item.title}"` : result?.error ?? "couldn't update");
  }

  async function handleImport() {
    const result = await library?.importFiles();
    if (!result) return;
    const parts = [];
    if (result.added.length) parts.push(result.added.length === 1 ? "1 file added" : `${result.added.length} files added`);
    for (const f of result.failed) parts.push(`${f.file}: ${f.error}`);
    setNotice(parts.join(". "));
  }

  async function handleNote() {
    const note = await library?.createNote({ title: "new note", body: "" });
    if (note) onOpen(note);
  }

  const totalSize = (items ?? []).reduce((sum, i) => sum + (i.size || 0), 0);

  return (
    <main className="flex flex-1 flex-col items-center gap-8 bg-white px-4 py-16 dark:bg-slate-900">
      <div className="flex flex-col items-center gap-2 text-center">
        <WifiOff size={22} className="text-(--accent)" />
        <p className="text-lg text-slate-600 dark:text-slate-300">offline library</p>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          saved on this computer, everything here opens without internet{items && items.length > 0 ? `. ${items.length} items, ${formatSize(totalSize) || "0 KB"}` : ""}
        </p>
        <div className="flex flex-wrap justify-center gap-2 pt-2">
          <button type="button" onClick={handleImport} className={secondary}>
            <FilePlus2 size={15} /> add files
          </button>
          <button type="button" onClick={handleNote} className={secondary}>
            <NotebookPen size={15} /> new note
          </button>
        </div>
        {notice && <p className="max-w-lg text-sm text-slate-500 dark:text-slate-400">{notice}</p>}
      </div>

      {items && items.length > 0 && (
        <div className="flex w-full max-w-2xl flex-col gap-3">
          <div className="relative w-full">
            <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-300 dark:text-slate-500" />
            <input
              type="text"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder="search saved pages"
              aria-label="search the offline library"
              className="w-full rounded-full border border-slate-200 bg-white py-2.5 pl-10 pr-5 text-sm text-slate-700 outline-none focus:border-(--accent) focus:ring-4 focus:ring-(--accent)/10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-x-4 gap-y-1 px-1" role="group" aria-label="show">
              {FILTERS.filter((f) => f.id === "all" || items.some((i) => i.kind === f.id)).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setKind(f.id)}
                  aria-pressed={kind === f.id}
                  className={`text-sm transition-colors duration-150 ${kind === f.id ? "text-slate-800 underline underline-offset-4 dark:text-slate-100" : "text-slate-400 hover:text-(--accent) dark:text-slate-500"}`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
              sort
              <select
                value={sort}
                onChange={(event) => setSort(event.target.value as Sort)}
                className="rounded-full border border-slate-200 bg-white px-3 py-1 text-sm text-slate-600 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <option value="newest">newest</option>
                <option value="name">name</option>
                <option value="size">size</option>
              </select>
            </label>
          </div>
        </div>
      )}

      {items === null ? null : items.length === 0 ? (
        <p className="max-w-sm text-center text-sm text-slate-500 dark:text-slate-400">
          nothing saved yet. open a page and press the save button next to the address bar (ctrl+s), or add pdfs, documents, routes and maps from this computer
        </p>
      ) : (
        <ul className="w-full max-w-2xl space-y-1">
          {shown.map((item) => (
            <li
              key={item.id}
              className="flex items-start justify-between gap-4 rounded-2xl px-3 py-3 transition-colors duration-150 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {editing === item.id ? (
                <form
                  className="flex w-full flex-wrap items-center gap-2"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    await library?.update(item.id, { title: draft.title, tags: draft.tags.split(",").map((t) => t.trim()) });
                    setEditing(null);
                  }}
                >
                  <input autoFocus aria-label="name" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} className={`${input} flex-[2]`} />
                  <input aria-label="tags" placeholder="tags, comma separated" value={draft.tags} onChange={(e) => setDraft({ ...draft, tags: e.target.value })} className={`${input} flex-1`} />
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
                    <button
                      type="button"
                      onClick={() => onOpen(item)}
                      disabled={!item.available}
                      className="text-left text-lg text-(--accent) hover:underline disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline"
                    >
                      {item.title}
                    </button>
                    <p className="flex flex-wrap gap-x-3 text-sm text-slate-500 dark:text-slate-400">
                      <span>{item.meta?.quote ? "passage" : KIND_LABEL[item.kind]}</span>
                      {Boolean(item.meta?.sample) && <span className="text-slate-700 dark:text-slate-200">sample</span>}
                      {item.sourceUrl && <span className="truncate">{host(item.sourceUrl)}</span>}
                      {item.size > 0 && <span>{formatSize(item.size)}</span>}
                      <span>{new Date(item.savedAt).toLocaleDateString()}</span>
                      {item.tags.length > 0 && <span>{item.tags.join(", ")}</span>}
                      {!item.available && <span className="text-red-500">file missing</span>}
                      {item.kind === "pdf" && item.available && pdfStatus(item) && <span title={pdfStatus(item)!.detail}>{pdfStatus(item)!.label}</span>}
                    </p>
                    {textMatches?.get(item.id) && (
                      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{textMatches.get(item.id)!.replace(/[\u0002\u0003]/g, "")}</p>
                    )}
                  </div>
                  {confirmId === item.id ? (
                    <span className="flex shrink-0 items-center gap-3 text-sm">
                      <button type="button" onClick={() => handleRemove(item.id)} className="text-red-500 hover:underline">
                        delete file
                      </button>
                      <button type="button" onClick={() => setConfirmId(null)} className="text-slate-500 hover:underline dark:text-slate-400">
                        keep
                      </button>
                    </span>
                  ) : (
                    <span className="flex shrink-0 items-center gap-3">
                      {(item.kind === "page" || item.kind === "pdf") && item.sourceUrl && (
                        <button
                          type="button"
                          aria-label="update copy from the web"
                          title="update copy from the web"
                          disabled={busy === item.id}
                          onClick={() => handleRefresh(item)}
                          className="text-slate-400 transition-colors duration-150 hover:text-(--accent) disabled:animate-spin dark:text-slate-500"
                        >
                          <RefreshCw size={16} />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label="rename or tag"
                        onClick={() => {
                          setDraft({ title: item.title, tags: item.tags.join(", ") });
                          setEditing(item.id);
                        }}
                        className="text-slate-400 transition-colors duration-150 hover:text-(--accent) dark:text-slate-500"
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmId(item.id)}
                        aria-label="delete from the library"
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
          {shown.length === 0 && <p className="text-center text-sm text-slate-400">nothing in the library matches "{filter}"</p>}
        </ul>
      )}
    </main>
  );
}
