import { useEffect, useRef, useState } from "react";
import { ArrowLeft, WifiOff } from "lucide-react";
import type { LibraryItem } from "../browser/types.ts";
import { go, useTitle } from "./usePage.ts";

// fjord://offline/<id>: notes. routes and maps open in fjord maps (fjord://maps?item=<id>)
export default function OfflineItemPage({ id }: { id: string }) {
  const library = window.electron?.library;
  const [item, setItem] = useState<LibraryItem | null | undefined>(undefined);
  const [saved, setSaved] = useState(true);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useTitle(item?.title ?? "offline library");

  useEffect(() => {
    library?.get(id).then((found) => {
      // older links to a route or map: show it on the map instead
      if (found && (found.kind === "route" || found.kind === "map")) {
        window.location.replace(`fjord://maps?item=${encodeURIComponent(found.id)}`);
        return;
      }
      setItem(found);
    });
  }, [id, library]);

  if (item === undefined) return null;
  if (item === null || item.kind !== "note") {
    return (
      <main className="flex flex-1 flex-col items-center gap-3 px-4 py-24 text-center text-slate-400 dark:text-slate-500">
        <p>this item isn't in the library anymore</p>
        <button type="button" onClick={() => go("fjord://offline")} className="text-(--accent) hover:underline">
          open the offline library
        </button>
      </main>
    );
  }

  function editNote(patch: { title?: string; body?: string }) {
    setItem((current) => (current ? { ...current, ...patch } : current));
    setSaved(false);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      await library?.update(id, patch);
      setSaved(true);
    }, 400);
  }

  return (
    <main className="flex flex-1 flex-col items-center gap-6 bg-white px-4 py-12 dark:bg-slate-900">
      <div className="flex w-full max-w-3xl items-center justify-between gap-4">
        <button type="button" onClick={() => go("fjord://offline")} className="flex items-center gap-2 text-sm text-slate-400 transition-colors duration-150 hover:text-(--accent)">
          <ArrowLeft size={14} /> offline library
        </button>
        <span className="flex items-center gap-1.5 text-sm text-slate-400 dark:text-slate-500">
          <WifiOff size={13} /> available offline
        </span>
      </div>

      <div className="flex w-full max-w-3xl flex-col gap-3">
        <input
          value={item.title}
          onChange={(e) => editNote({ title: e.target.value })}
          aria-label="note title"
          className="bg-transparent font-serif text-4xl text-slate-900 outline-none dark:text-slate-100"
        />
        <textarea
          value={item.body ?? ""}
          onChange={(e) => editNote({ body: e.target.value })}
          aria-label="note"
          placeholder="write something"
          className="min-h-[24rem] w-full resize-y rounded-2xl border border-slate-200 bg-white p-4 text-slate-700 outline-none focus:border-(--accent) dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        />
        <p className="text-right text-xs text-slate-400">{saved ? "saved" : "saving"}</p>
      </div>
    </main>
  );
}
