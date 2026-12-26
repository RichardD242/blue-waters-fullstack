import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Backpack, Check, Copy, FilePlus2, Library, Map as MapIcon, Share2, Trash2, WifiOff, X } from "lucide-react";
import type { LibraryItem, LibraryKind, TripPack } from "../browser/types.ts";
import { formatSize, readinessText } from "./usePacks.ts";
import { go, useTitle } from "./usePage.ts";
import { useAppState } from "../fjordranger/appState.ts";

const GROUPS: { label: string; kinds: LibraryKind[] }[] = [
  { label: "maps and routes", kinds: ["map", "route"] },
  { label: "documents", kinds: ["pdf", "document"] },
  { label: "web pages", kinds: ["page"] },
  { label: "notes", kinds: ["note"] },
  { label: "images", kinds: ["image"] },
];
const KIND_LABEL: Record<LibraryKind, string> = { page: "saved page", pdf: "pdf", document: "document", note: "note", route: "route", map: "map", image: "image" };

const secondary =
  "flex items-center gap-2 rounded-full border border-slate-200 px-4 py-2 text-sm text-slate-600 transition-colors duration-150 hover:border-(--accent) hover:text-(--accent) dark:border-slate-700 dark:text-slate-300";
const field =
  "rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 outline-none focus:border-(--accent) dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";

// fjord://packs/<id>
export default function PackPage({ id }: { id: string }) {
  const bridge = window.electron?.packs;
  const library = window.electron?.library;
  const [pack, setPack] = useState<TripPack | null | undefined>(undefined);
  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>([]);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState("");
  const [textMatches, setTextMatches] = useState<Set<string> | null>(null);
  const [newItem, setNewItem] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [notice, setNotice] = useState("");
  const notesTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [adding, setAdding] = useState(false);
  // a route in this pack that an offered region would cover, but the map isn't in the pack yet
  const neededRegion = pack?.routes?.find((r) => r.state === "map-needed" && r.regionId) ?? null;
  // no offered region has it: in offroad mode, Fjord Atlas can make the map for the route
  const offroad = useAppState().mode === "offroad";
  const atlasRoute = !neededRegion && offroad ? pack?.routes?.find((r) => ["map-needed", "route-only", "partial"].includes(r.state)) ?? null : null;

  /** adds the region's map to the library (once) and to this pack */
  async function addRegion(regionId: string) {
    setAdding(true);
    const result = await window.electron?.maps?.install(regionId);
    setAdding(false);
    if (result?.ok) await bridge?.addItems?.(id, [result.item.id]);
    else if (result) setNotice(result.error);
  }
  useTitle(pack?.name ?? "trip pack");

  useEffect(() => {
    if (!bridge) return;
    const load = () => bridge.get?.(id).then(setPack);
    load();
    library?.list().then(setLibraryItems);
    return bridge.onChanged((change) => {
      if (change.kind === "packs" || change.kind === "library") {
        load();
        library?.list().then(setLibraryItems);
      }
    });
  }, [id, bridge, library]);

  // search inside this pack: titles, and the words inside its saved resources
  useEffect(() => {
    const q = filter.trim();
    if (!q || !library) {
      setTextMatches(null);
      return;
    }
    let alive = true;
    const t = setTimeout(() => library.search(q).then((rows) => alive && setTextMatches(new Set(rows.map((r) => r.itemId)))), 120);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [filter, library]);

  const resources = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (pack?.resources ?? []).filter((r) => !q || r.title.toLowerCase().includes(q) || textMatches?.has(r.id));
  }, [pack, filter, textMatches]);

  if (pack === undefined) return null;
  if (pack === null) {
    return (
      <main className="flex flex-1 flex-col items-center gap-3 px-4 py-24 text-center text-slate-400 dark:text-slate-500">
        <p>this pack doesn't exist anymore</p>
        <button type="button" onClick={() => go("fjord://packs")} className="text-(--accent) hover:underline">
          all trip packs
        </button>
      </main>
    );
  }

  const images = libraryItems.filter((i) => i.kind === "image" && i.available);
  const notInPack = libraryItems.filter((i) => !pack.items.includes(i.id));

  function saveNotes(notes: string) {
    setPack({ ...pack!, notes });
    clearTimeout(notesTimer.current);
    notesTimer.current = setTimeout(() => bridge?.update?.(id, { notes }), 400);
  }

  function setChecklist(list: TripPack["checklist"]) {
    setPack({ ...pack!, checklist: list });
    bridge?.setChecklist?.(id, list);
  }

  async function share() {
    setNotice("");
    const result = await bridge?.exportFile?.(id);
    if (result) setNotice(result.ok ? `saved as one file, ${formatSize(result.size)}` : result.error);
  }

  return (
    <main className="flex flex-1 flex-col items-center gap-8 bg-white px-4 py-12 dark:bg-slate-900">
      <div className="flex w-full max-w-3xl flex-col gap-5">
        <button type="button" onClick={() => go("fjord://packs")} className="flex items-center gap-2 self-start text-sm text-slate-400 transition-colors duration-150 hover:text-(--accent)">
          <ArrowLeft size={14} /> trip packs
        </button>

        {pack.cover ? (
          <img src={`fjord://offline/image/${pack.cover}`} alt="" className="h-40 w-full rounded-2xl object-cover" />
        ) : (
          <div className="flex h-24 w-full items-center justify-center rounded-2xl bg-(--accent)/10 text-(--accent)">
            <Backpack size={26} />
          </div>
        )}

        <div className="flex flex-col gap-2">
          <input
            value={pack.name}
            onChange={(e) => setPack({ ...pack, name: e.target.value })}
            onBlur={(e) => bridge?.update?.(id, { name: e.target.value })}
            aria-label="pack name"
            className="bg-transparent font-serif text-4xl text-slate-900 outline-none dark:text-slate-100"
          />
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500 dark:text-slate-400">
            <span className={`flex items-center gap-1.5 ${pack.readiness === "partial" ? "text-amber-600 dark:text-amber-400" : ""}`}>
              {pack.readiness === "ready" && <WifiOff size={13} />}
              {readinessText(pack)}
            </span>
            <span>{pack.total === 1 ? "1 resource" : `${pack.total} resources`}</span>
            <span>{formatSize(pack.size)}</span>
            {pack.sample && <span>sample pack</span>}
          </p>
          {pack.issues && pack.issues.length > 0 && (
            <ul className="space-y-0.5 text-sm text-amber-700 dark:text-amber-400">
              {pack.issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          )}
          {neededRegion && (
            <button type="button" onClick={() => addRegion(neededRegion.regionId!)} disabled={adding} className="self-start text-sm text-(--accent) hover:underline disabled:opacity-50">
              {adding ? "adding the map" : `add the ${neededRegion.regionName} map to this pack`}
            </button>
          )}
          {atlasRoute && (
            <button type="button" onClick={() => go(`fjord://atlas?${new URLSearchParams({ pack: id, route: atlasRoute.id })}`)} className="self-start text-sm text-(--accent) hover:underline">
              make a map for {atlasRoute.title} with Atlas
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {pack.resources.some((r) => r.kind === "map" || r.kind === "route") && (
            <button type="button" onClick={() => go(`fjord://maps?pack=${id}`)} className={secondary}>
              <MapIcon size={15} /> open map
            </button>
          )}
          <button type="button" onClick={() => setPicking((v) => !v)} className={secondary} aria-expanded={picking}>
            <Library size={15} /> add from library
          </button>
          <button type="button" onClick={() => bridge?.addFiles?.(id)} className={secondary}>
            <FilePlus2 size={15} /> add files
          </button>
          <button type="button" onClick={share} className={secondary}>
            <Share2 size={15} /> share as a file
          </button>
          <button type="button" onClick={async () => {
            const copy = await bridge?.duplicate?.(id);
            if (copy) go(`fjord://packs/${copy.id}`);
          }} className={secondary}>
            <Copy size={15} /> duplicate
          </button>
          {confirmDelete ? (
            <span className="flex items-center gap-3 px-2 text-sm">
              <span className="text-slate-500">delete this pack? its files stay in the library</span>
              <button type="button" onClick={async () => {
                await bridge?.remove?.(id);
                go("fjord://packs");
              }} className="text-red-500 hover:underline">
                delete pack
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="text-slate-400 hover:underline">
                keep
              </button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className={`${secondary} hover:border-red-400 hover:text-red-500`}>
              <Trash2 size={15} /> delete pack
            </button>
          )}
        </div>
        {notice && <p className="text-sm text-slate-500 dark:text-slate-400">{notice}</p>}

        {picking && (
          <div className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/60">
            {notInPack.length === 0 ? (
              <p className="text-sm text-slate-400">everything in the library is already in this pack</p>
            ) : (
              <>
                <ul className="max-h-72 space-y-1 overflow-y-auto">
                  {notInPack.map((item) => (
                    <li key={item.id}>
                      <label className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-white dark:hover:bg-slate-900">
                        <input
                          type="checkbox"
                          checked={picked.has(item.id)}
                          onChange={(e) => {
                            const next = new Set(picked);
                            if (e.target.checked) next.add(item.id);
                            else next.delete(item.id);
                            setPicked(next);
                          }}
                          className="accent-(--accent)"
                        />
                        <span className="truncate text-slate-700 dark:text-slate-200">{item.title}</span>
                        <span className="ml-auto shrink-0 text-xs text-slate-400">{KIND_LABEL[item.kind]}</span>
                      </label>
                    </li>
                  ))}
                </ul>
                <div className="flex justify-end gap-3 pt-3">
                  <button type="button" onClick={() => setPicking(false)} className="text-sm text-slate-400 hover:underline">
                    cancel
                  </button>
                  <button
                    type="button"
                    disabled={picked.size === 0}
                    onClick={async () => {
                      await bridge?.addItems?.(id, [...picked]);
                      setPicked(new Set());
                      setPicking(false);
                    }}
                    className="rounded-full bg-(--accent) px-4 py-1.5 text-sm text-(--accent-contrast) disabled:opacity-40"
                  >
                    add {picked.size || ""}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {pack.resources.length > 3 && (
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="search this pack" aria-label="search this pack" className={field} />
        )}

        {pack.resources.length === 0 && (
          <p className="text-sm text-slate-400 dark:text-slate-500">nothing in this pack yet. add saved pages, pdfs, routes, maps or notes from the library.</p>
        )}

        {GROUPS.map((group) => {
          const list = resources.filter((r) => group.kinds.includes(r.kind));
          if (list.length === 0) return null;
          return (
            <section key={group.label}>
              <h2 className="px-3 pb-1 text-sm font-medium text-slate-500 dark:text-slate-400">{group.label}</h2>
              <ul className="space-y-1">
                {list.map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-4 rounded-2xl px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800">
                    <div className="min-w-0">
                      <button
                        type="button"
                        disabled={!item.available}
                        onClick={() => library?.open(item.id)}
                        className="text-left text-lg text-(--accent) hover:underline disabled:text-slate-400 disabled:no-underline"
                      >
                        {item.title}
                      </button>
                      <p className="flex flex-wrap gap-x-3 text-sm text-slate-400 dark:text-slate-500">
                        <span>{KIND_LABEL[item.kind]}</span>
                        {item.size > 0 && <span>{formatSize(item.size)}</span>}
                        {!item.available ? (
                          <span className="text-red-500">file missing</span>
                        ) : item.kind === "route" ? (
                          <RouteState route={pack.routes?.find((r) => r.id === item.id)} />
                        ) : (
                          <span>available offline</span>
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => bridge?.removeItem?.(id, item.id)}
                      title="remove from this pack (the file stays in the library)"
                      aria-label="remove from this pack"
                      className="shrink-0 text-slate-300 transition-colors duration-150 hover:text-(--accent) dark:text-slate-600"
                    >
                      <X size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}

        <section>
          <h2 className="px-3 pb-1 text-sm font-medium text-slate-500 dark:text-slate-400">checklist</h2>
          <ul className="space-y-0.5">
            {pack.checklist.map((entry) => (
              <li key={entry.id} className="group flex items-center gap-3 rounded-xl px-3 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={entry.done}
                  onClick={() => setChecklist(pack.checklist.map((c) => (c.id === entry.id ? { ...c, done: !c.done } : c)))}
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${entry.done ? "border-(--accent) bg-(--accent) text-(--accent-contrast)" : "border-slate-300 dark:border-slate-600"}`}
                >
                  {entry.done && <Check size={12} />}
                </button>
                <span className={`flex-1 ${entry.done ? "text-slate-400 line-through" : "text-slate-700 dark:text-slate-200"}`}>{entry.text}</span>
                <button
                  type="button"
                  aria-label="remove from checklist"
                  onClick={() => setChecklist(pack.checklist.filter((c) => c.id !== entry.id))}
                  className="text-slate-300 opacity-0 transition-opacity hover:text-red-500 focus:opacity-100 group-hover:opacity-100"
                >
                  <X size={14} />
                </button>
              </li>
            ))}
          </ul>
          <form
            className="px-3 pt-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!newItem.trim()) return;
              setChecklist([...pack.checklist, { id: crypto.randomUUID(), text: newItem.trim(), done: false }]);
              setNewItem("");
            }}
          >
            <input value={newItem} onChange={(e) => setNewItem(e.target.value)} placeholder="add to the checklist" aria-label="add to the checklist" className={`${field} w-full`} />
          </form>
        </section>

        <section>
          <h2 className="px-3 pb-1 text-sm font-medium text-slate-500 dark:text-slate-400">notes</h2>
          <textarea
            value={pack.notes}
            onChange={(e) => saveNotes(e.target.value)}
            placeholder="anything you want to remember for this trip"
            aria-label="pack notes"
            className="min-h-32 w-full resize-y rounded-2xl border border-slate-200 bg-white p-4 text-slate-700 outline-none focus:border-(--accent) dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </section>

        {images.length > 0 && (
          <label className="flex items-center gap-2 px-3 text-sm text-slate-500 dark:text-slate-400">
            cover
            <select
              value={pack.cover ?? ""}
              onChange={(e) => bridge?.update?.(id, { cover: e.target.value || null })}
              className="rounded-full border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="">environment colour</option>
              {images.map((img) => (
                <option key={img.id} value={img.id}>
                  {img.title}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </main>
  );
}

/** what a route in this pack can do offline, in a few words */
function RouteState({ route }: { route?: NonNullable<TripPack["routes"]>[number] }) {
  if (!route) return <span>available offline</span>;
  switch (route.state) {
    case "ready":
      return <span>on an offline map</span>;
    case "checking":
      return <span>checking the map</span>;
    case "partial":
      return (
        <span className="text-amber-700 dark:text-amber-400">
          {Math.max(1, Math.min(99, Math.floor(route.covered * 100)))}% {route.mapIds.length > 1 ? "on the best map, split across maps" : "on an offline map"}
        </span>
      );
    case "map-needed":
      return <span className="text-amber-700 dark:text-amber-400">map not added yet</span>;
    case "invalid":
      return <span className="text-amber-700 dark:text-amber-400">can't be used</span>;
    default:
      return <span className="text-amber-700 dark:text-amber-400">route only, no map</span>;
  }
}
