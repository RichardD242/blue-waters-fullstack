import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { AlertTriangle, ArrowLeft, Check, Copy, Ellipsis, FilePlus2, HardDriveDownload, Image as ImageIcon, Library, Loader2, NotebookPen, Plus, Share2, Trash2, WifiOff, X } from "lucide-react";
import type { LibraryItem, LibraryKind, ReviewRow, TripPack } from "../browser/types.ts";
import type { MapRegion } from "../electron.d.ts";
import MoreMenu from "./MoreMenu.tsx";
import { useCapture } from "./SaveTabsPage.tsx";
import { formatSize } from "./usePacks.ts";
import { go, usePageInfo, useTitle } from "./usePage.ts";
import { field, hostOf, muted, primary, ring, secondary, shortDate, textButton, warn } from "./ui.ts";

const GROUPS: { id: string; label: string; kinds: LibraryKind[] }[] = [
  { id: "maps", label: "maps and routes", kinds: ["map", "route"] },
  { id: "pages", label: "websites", kinds: ["page"] },
  { id: "documents", label: "documents", kinds: ["pdf", "document"] },
  { id: "notes", label: "notes and passages", kinds: ["note"] },
  { id: "images", label: "images", kinds: ["image"] },
];
const KIND_LABEL: Record<LibraryKind, string> = { page: "website", pdf: "pdf", document: "document", note: "note", route: "route", map: "map", image: "image" };

// fjord://packs/<id>: everything for one trip
export default function PackPage({ id }: { id: string }) {
  const bridge = window.electron?.packs;
  const library = window.electron?.library;
  const info = usePageInfo();
  const job = useCapture();
  const [pack, setPack] = useState<TripPack | null | undefined>(undefined);
  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>([]);
  const [regions, setRegions] = useState<MapRegion[]>([]);
  const [picking, setPicking] = useState<"library" | "map" | null>(null);
  const [filter, setFilter] = useState("");
  const [textMatches, setTextMatches] = useState<Set<string> | null>(null);
  const [newItem, setNewItem] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [notice, setNotice] = useState("");
  const notesTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const unsaved = useRef<string | null>(null);
  useTitle(pack?.name ?? "trip pack");

  useEffect(() => {
    if (!bridge) return;
    const load = () =>
      bridge.get?.(id).then((found) => {
        // what's being typed right now isn't replaced by an older version
        setPack((now) => (found && now && unsaved.current !== null ? { ...found, notes: unsaved.current } : found));
      });
    load();
    library?.list().then(setLibraryItems);
    window.electron?.maps?.regions().then(setRegions);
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
      <main className={`flex flex-1 flex-col items-center gap-3 px-4 py-24 text-center ${muted}`}>
        <p>this pack doesn't exist anymore</p>
        <button type="button" onClick={() => go("fjord://packs")} className={textButton}>
          all trip packs
        </button>
      </main>
    );
  }

  const images = libraryItems.filter((i) => i.kind === "image" && i.available);
  const outside = libraryItems.filter((i) => !pack.items.includes(i.id));
  const canOpen = pack.resources.some((r) => ["page", "pdf", "map", "route"].includes(r.kind));
  const hasMap = pack.resources.some((r) => r.kind === "map");
  const reviewOf = (itemId: string) => pack.review?.find((r) => r.itemId === itemId);

  function saveNotes(notes: string) {
    setPack({ ...pack!, notes });
    unsaved.current = notes;
    clearTimeout(notesTimer.current);
    notesTimer.current = setTimeout(async () => {
      await bridge?.update?.(id, { notes });
      if (unsaved.current === notes) unsaved.current = null;
    }, 400);
  }

  function setChecklist(list: TripPack["checklist"]) {
    setPack({ ...pack!, checklist: list });
    bridge?.setChecklist?.(id, list);
  }

  async function openTrip() {
    setNotice("");
    const r = await bridge?.openTrip?.(id);
    if (!r) return;
    const tabs = (n: number) => (n === 1 ? "1 tab" : `${n} tabs`);
    const parts = [
      r.opened ? `${tabs(r.opened)} opened next to this one${r.online ? "" : ", with your saved copies"}` : "",
      r.already ? `${tabs(r.already)} ${r.already === 1 ? "was" : "were"} already open` : "",
      r.left ? `${r.left} more pages are in the list below` : "",
      r.unusable ? `${r.unusable} couldn't be opened, see below` : "",
    ].filter(Boolean);
    setNotice(parts.join(". ") || "there's nothing to open yet");
  }

  async function addFiles() {
    const result = await bridge?.addFiles?.(id);
    if (result?.failed.length) setNotice(result.failed.map((f) => `${f.file}: ${f.error}`).join(". "));
  }

  async function newNote() {
    const note = await library?.createNote({ title: "new note", body: "" });
    if (!note) return;
    await bridge?.addItems?.(id, [note.id]);
    go(`fjord://offline/${note.id}`);
  }

  async function share() {
    setNotice("");
    const result = await bridge?.exportFile?.(id);
    if (result) setNotice(result.ok ? `saved as one file, ${formatSize(result.size)}` : result.error);
  }

  async function duplicate() {
    const copy = await bridge?.duplicate?.(id);
    if (copy) go(`fjord://packs/${copy.id}`);
  }

  async function deletePack() {
    if (pack!.sample) await bridge?.removeSample?.(id);
    else await bridge?.remove?.(id);
    go("fjord://packs");
  }

  const groupAction = (group: string): ReactNode => {
    if (group === "maps") return <button type="button" onClick={() => setPicking(picking === "map" ? null : "map")} aria-expanded={picking === "map"} className={textButton}>add a map</button>;
    if (group === "pages" && !info.private && !info.military) return <button type="button" onClick={() => go(`fjord://packs?save=tabs&pack=${id}`)} className={textButton}>save open tabs</button>;
    if (group === "notes") return <button type="button" onClick={newNote} className={textButton}>write a note</button>;
    if (group === "documents") return <button type="button" onClick={addFiles} className={textButton}>add files</button>;
    return null;
  };

  return (
    <main className="flex flex-1 flex-col items-center bg-white px-6 pb-16 pt-8 dark:bg-slate-900">
      <div className="flex w-full max-w-5xl flex-col gap-5">
        <button type="button" onClick={() => go("fjord://packs")} className={`flex items-center gap-2 self-start rounded text-sm hover:text-(--accent) ${muted} ${ring}`}>
          <ArrowLeft size={14} /> trip packs
        </button>

        {pack.cover && <img src={`fjord://offline/image/${pack.cover}`} alt="" className="h-40 w-full rounded-2xl object-cover" />}

        <header className="flex flex-col gap-1.5">
          <input
            value={pack.name}
            onChange={(e) => setPack({ ...pack, name: e.target.value })}
            onBlur={(e) => bridge?.update?.(id, { name: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            aria-label="pack name"
            className="w-full rounded-lg bg-transparent font-serif text-4xl text-slate-900 outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-200 dark:text-slate-100 dark:focus-visible:outline-slate-700"
          />
          <p className={`flex flex-wrap items-center gap-x-4 gap-y-1 text-sm ${muted}`}>
            {pack.sample && <span className="text-slate-700 dark:text-slate-200">a sample to try things out, not a real trip</span>}
            <span>{pack.total === 0 ? "nothing in it yet" : pack.total === 1 ? "1 thing in it" : `${pack.total} things in it`}</span>
            {pack.size > 0 && <span>{formatSize(pack.size)}</span>}
          </p>
        </header>

        <div className="flex flex-wrap items-center gap-2">
          {canOpen && (
            <button type="button" onClick={openTrip} className={primary} title="opens its pages and map as tabs">
              open trip
            </button>
          )}
          {!info.private && !info.military && (
            <button type="button" onClick={() => go(`fjord://packs?save=tabs&pack=${id}`)} className={canOpen ? secondary : primary}>
              <HardDriveDownload size={15} /> save open tabs
            </button>
          )}
          <MoreMenu
            label="add to this pack"
            className={secondary}
            items={[
              { label: "from the library", icon: <Library size={15} />, run: () => setPicking("library") },
              { label: "files from this computer", icon: <FilePlus2 size={15} />, run: addFiles },
              { label: "a new note", icon: <NotebookPen size={15} />, run: newNote },
            ]}
          >
            <Plus size={15} /> add
          </MoreMenu>
          <MoreMenu
            label="more"
            className={`${secondary} px-2.5`}
            items={[
              { label: "share as a file", icon: <Share2 size={15} />, run: share },
              { label: "duplicate", icon: <Copy size={15} />, run: duplicate },
              { label: pack.sample ? "delete the sample" : "delete pack", icon: <Trash2 size={15} />, danger: true, run: () => setConfirmDelete(true) },
            ]}
          >
            <Ellipsis size={16} />
          </MoreMenu>
        </div>
        {confirmDelete && (
          <p role="alertdialog" aria-label="delete" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="text-slate-600 dark:text-slate-300">
              {pack.sample ? "delete the sample with its example page, route and note? the innsbruck map stays in your library" : "delete this pack? everything in it stays in the library"}
            </span>
            <button type="button" autoFocus onClick={deletePack} className={`rounded text-red-600 hover:underline dark:text-red-400 ${ring}`}>
              delete
            </button>
            <button type="button" onClick={() => setConfirmDelete(false)} className={`rounded hover:underline ${muted} ${ring}`}>
              keep
            </button>
          </p>
        )}
        {job?.packId === id && job.state === "saving" && (
          <p role="status" className={`flex items-center gap-2 text-sm ${muted}`}>
            <Loader2 size={14} className="animate-spin" /> saving {job.pages.filter((p) => p.state !== "waiting").length} of {job.pages.length} pages
            <button type="button" onClick={() => go(`fjord://packs?save=tabs&pack=${id}`)} className={textButton}>
              show
            </button>
          </p>
        )}
        {notice && (
          <p role="status" className="text-sm text-slate-600 dark:text-slate-300">
            {notice}
          </p>
        )}

        {picking === "library" && <LibraryPicker items={outside} onClose={() => setPicking(null)} onAdd={(ids) => bridge?.addItems?.(id, ids)} />}

        <div className="grid items-start gap-x-12 gap-y-8 pt-2 lg:grid-cols-[minmax(0,1fr)_19rem]">
          <div className="flex min-w-0 flex-col gap-7">
            {pack.total > 0 && <Review pack={pack} onNotice={setNotice} onAddFiles={addFiles} />}

            {pack.resources.length > 5 && (
              <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="search this pack" aria-label="search this pack" className={field} />
            )}
            {filter.trim() && resources.length === 0 && <p className={`text-sm ${muted}`}>nothing in this pack matches "{filter}"</p>}

            {GROUPS.map((group) => {
              const list = resources.filter((r) => group.kinds.includes(r.kind));
              const optional = group.id === "images" || group.id === "documents";
              if (list.length === 0 && (optional || filter.trim())) return null;
              return (
                <section key={group.id} aria-label={group.label}>
                  <div className="flex items-baseline justify-between gap-4 border-b border-slate-100 pb-1.5 dark:border-slate-800">
                    <h2 className="text-sm font-medium text-slate-600 dark:text-slate-300">{group.label}</h2>
                    {groupAction(group.id)}
                  </div>
                  {group.id === "maps" && picking === "map" && (
                    <MapPicker
                      pack={pack}
                      maps={outside.filter((i) => i.kind === "map" && i.available && !i.meta?.error)}
                      regions={regions.filter((r) => r.status !== "installed" || !r.itemId)}
                      onDone={() => setPicking(null)}
                      onNotice={setNotice}
                    />
                  )}
                  {list.length === 0 ? (
                    <p className={`pt-2 text-sm ${muted}`}>
                      {group.id === "maps" ? "no map yet" : group.id === "pages" ? "no websites yet. open what you need in tabs, then save them here together" : "no notes yet. mark text on a page and right-click to keep it"}
                    </p>
                  ) : (
                    <ul className="pt-1">
                      {list.map((item) => (
                        <Resource key={item.id} item={item} review={reviewOf(item.id)} onRemove={() => bridge?.removeItem?.(id, item.id)} />
                      ))}
                    </ul>
                  )}
                  {group.id === "maps" && (hasMap || list.some((r) => r.kind === "route")) && list.length > 0 && (
                    <button type="button" onClick={() => go(`fjord://maps?pack=${id}`)} className={`${textButton} mt-1`}>
                      show on the map
                    </button>
                  )}
                </section>
              );
            })}
          </div>

          <div className="flex min-w-0 flex-col gap-7 lg:sticky lg:top-8">
            <section aria-label="checklist">
              <h2 className="border-b border-slate-100 pb-1.5 text-sm font-medium text-slate-600 dark:border-slate-800 dark:text-slate-300">
                checklist{pack.checklist.length > 0 && <span className={`font-normal ${muted}`}> {pack.checklist.filter((c) => c.done).length} of {pack.checklist.length}</span>}
              </h2>
              <ul className="pt-1.5">
                {pack.checklist.map((entry) => (
                  <li key={entry.id} className="group flex items-start gap-3 rounded-xl py-1.5">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={entry.done}
                      aria-label={entry.text}
                      onClick={() => setChecklist(pack.checklist.map((c) => (c.id === entry.id ? { ...c, done: !c.done } : c)))}
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${ring} ${entry.done ? "border-(--accent) bg-(--accent) text-(--accent-contrast)" : "border-slate-300 dark:border-slate-600"}`}
                    >
                      {entry.done && <Check size={12} />}
                    </button>
                    <span className={`min-w-0 flex-1 [overflow-wrap:anywhere] ${entry.done ? `line-through ${muted}` : "text-slate-700 dark:text-slate-200"}`}>{entry.text}</span>
                    <button
                      type="button"
                      aria-label={`remove ${entry.text}`}
                      onClick={() => setChecklist(pack.checklist.filter((c) => c.id !== entry.id))}
                      className={`mt-1 text-slate-400 opacity-0 transition-opacity hover:text-red-500 focus:opacity-100 group-hover:opacity-100 ${ring}`}
                    >
                      <X size={14} />
                    </button>
                  </li>
                ))}
              </ul>
              <form
                className="pt-1.5"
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

            <section aria-label="trip notes">
              <h2 className="pb-2 text-sm font-medium text-slate-600 dark:text-slate-300">plan</h2>
              <textarea
                value={pack.notes}
                onChange={(e) => saveNotes(e.target.value)}
                placeholder="trains, times, phone numbers, who's coming"
                aria-label="trip notes"
                className="min-h-40 w-full resize-y rounded-2xl border border-slate-200 bg-white p-4 text-slate-700 outline-none focus:border-(--accent) dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </section>

            {images.length > 0 && (
              <label className={`flex items-center gap-2 text-sm ${muted}`}>
                <ImageIcon size={14} /> cover
                <select value={pack.cover ?? ""} onChange={(e) => bridge?.update?.(id, { cover: e.target.value || null })} className={`${field} min-w-0 flex-1 py-1`}>
                  <option value="">none</option>
                  {images.map((img) => (
                    <option key={img.id} value={img.id}>
                      {img.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

function Resource({ item, review, onRemove }: { item: LibraryItem; review?: ReviewRow; onRemove: () => void }) {
  const library = window.electron?.library;
  const quote = typeof item.meta?.quote === "string";
  const kind = quote ? "passage" : KIND_LABEL[item.kind];
  return (
    <li className="group -mx-3 flex items-start justify-between gap-4 rounded-2xl px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800">
      <div className="min-w-0">
        <button
          type="button"
          disabled={!item.available}
          onClick={() => library?.open(item.id)}
          className={`max-w-full rounded text-left text-(--accent) [overflow-wrap:anywhere] hover:underline disabled:text-slate-500 disabled:no-underline ${ring}`}
        >
          {item.title}
        </button>
        <p className={`flex flex-wrap gap-x-3 text-sm ${muted}`}>
          {item.kind !== "page" && <span>{kind}</span>}
          {item.sourceUrl && <span>{hostOf(item.sourceUrl)}</span>}
          {(item.kind === "page" || item.kind === "pdf") && <span>saved {shortDate(item.updatedAt ?? item.savedAt)}</span>}
          {item.kind === "map" && <span>{formatSize(item.size)}</span>}
          {item.kind === "route" && Number(item.meta?.km) > 0 && <span>{String(item.meta!.km)} km</span>}
          {review?.state === "attention" && <span className={warn}>needs attention</span>}
          {item.kind === "page" && item.available && (
            <button type="button" onClick={() => go(`fjord://offline/${item.id}`)} className={textButton}>
              read
            </button>
          )}
        </p>
      </div>
      <button
        type="button"
        onClick={onRemove}
        title="take out of this pack (it stays in the library)"
        aria-label={`take ${item.title} out of this pack`}
        className={`mt-1 shrink-0 text-slate-400 transition-colors duration-150 hover:text-(--accent) dark:text-slate-500 ${ring}`}
      >
        <X size={16} />
      </button>
    </li>
  );
}

/** before you go: what works offline right now, and the one step that fixes each thing that doesn't */
function Review({ pack, onNotice, onAddFiles }: { pack: TripPack; onNotice: (text: string) => void; onAddFiles: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const rows = pack.review ?? [];
  const attention = rows.filter((r) => r.state === "attention");
  const hints = rows.filter((r) => r.state === "hint");
  const checking = rows.some((r) => r.state === "checking");
  const works = rows.filter((r) => r.state === "ok" || r.state === "hint");
  const noMap = !pack.resources.some((r) => r.kind === "map" || r.kind === "route");
  const open = pack.checklist.filter((c) => !c.done).length;

  async function fix(row: ReviewRow) {
    if (!row.fix) return;
    const key = row.itemId ?? row.title;
    onNotice("");
    setBusy(key);
    const { packs, library, maps } = window.electron ?? {};
    let error = "";
    switch (row.fix.type) {
      case "refresh": {
        const r = await library?.refresh(row.itemId!);
        if (r && !r.ok) error = `${row.title}: ${r.error}`;
        break;
      }
      case "add-item":
        await packs?.addItems?.(pack.id, [row.fix.itemId]);
        break;
      case "add-region": {
        const r = await maps?.install(row.fix.regionId);
        if (r?.ok) await packs?.addItems?.(pack.id, [r.item.id]);
        else if (r) error = r.error;
        break;
      }
      case "atlas":
        go(`fjord://atlas?${new URLSearchParams({ pack: pack.id, route: row.itemId! })}`);
        break;
      case "add-files":
        onAddFiles();
        break;
      case "open":
        await library?.open(row.itemId!);
        break;
      case "drop-missing":
        await packs?.dropMissing?.(pack.id);
        break;
    }
    setBusy(null);
    if (error) onNotice(error);
  }

  const label = (row: ReviewRow) => {
    switch (row.fix?.type) {
      case "refresh":
        return row.state === "hint" ? "save it again" : "download it again";
      case "add-item":
        return `add ${row.fix.label}, it's on this computer`;
      case "add-region":
        return `add the ${row.fix.label} map`;
      case "atlas":
        return "make a map with Atlas";
      case "add-files":
        return "add the file again";
      case "open":
        return "open it";
      case "drop-missing":
        return "take out of the list";
      default:
        return "";
    }
  };

  const line = (row: ReviewRow) => (
    <li key={row.itemId ?? row.title} className="flex flex-wrap items-baseline gap-x-3 text-sm">
      <span className="min-w-0 text-slate-700 [overflow-wrap:anywhere] dark:text-slate-200">{row.title}</span>
      <span className={row.state === "attention" ? warn : muted}>{row.text}</span>
      {row.fix && (
        <button type="button" disabled={busy !== null} onClick={() => fix(row)} className={`${textButton} text-left`}>
          {busy === (row.itemId ?? row.title) ? "one moment" : label(row)}
        </button>
      )}
    </li>
  );

  return (
    <section aria-label="before you go" className="rounded-2xl bg-slate-50 px-5 py-4 dark:bg-slate-800/60">
      <h2 role="status" className="flex items-center gap-2 font-serif text-xl text-slate-900 dark:text-slate-100">
        {attention.length > 0 ? <AlertTriangle size={16} className={`shrink-0 ${warn}`} /> : checking ? <Loader2 size={16} className="shrink-0 animate-spin" /> : <WifiOff size={16} className="shrink-0" />}
        {attention.length > 0 ? (attention.length === 1 ? "1 thing won't work offline yet" : `${attention.length} things won't work offline yet`) : checking ? "checking the map along your route" : "ready offline"}
      </h2>
      {(attention.length > 0 || hints.length > 0) && <ul className="space-y-2 pt-3">{[...attention, ...hints].map(line)}</ul>}
      <div className={`flex flex-wrap gap-x-4 gap-y-1 pt-2 text-sm ${muted}`}>
        {works.length > 0 && (
          <button type="button" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)} className={`rounded hover:text-(--accent) hover:underline ${ring}`}>
            {works.length === 1 ? "1 thing opens" : `${works.length} things open`} without internet
          </button>
        )}
        {noMap && <span>no map or route in this pack</span>}
        {open > 0 && <span>{open} left on the checklist</span>}
      </div>
      {showAll && (
        <ul className="space-y-1 pt-3 text-sm">
          {works.map((r) => (
            <li key={r.itemId} className="flex items-baseline gap-2">
              <Check size={13} className="shrink-0 translate-y-0.5 text-(--accent)" />
              <span className="min-w-0 truncate text-slate-700 dark:text-slate-200">{r.title}</span>
              {r.kind === "route" && <span className={`shrink-0 ${muted}`}>{r.text}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** maps already on this computer first, then the ones fjord ranger offers, then making one */
function MapPicker({ pack, maps, regions, onDone, onNotice }: { pack: TripPack; maps: LibraryItem[]; regions: MapRegion[]; onDone: () => void; onNotice: (text: string) => void }) {
  const [busy, setBusy] = useState("");
  const route = pack.resources.find((r) => r.kind === "route" && r.available);
  const row = "flex items-baseline justify-between gap-4 py-1";
  async function addMap(itemId: string) {
    await window.electron?.packs?.addItems?.(pack.id, [itemId]);
    onDone();
  }
  async function addRegion(region: MapRegion) {
    setBusy(region.id);
    const result = await window.electron?.maps?.install(region.id);
    setBusy("");
    if (result?.ok) await addMap(result.item.id);
    else if (result) onNotice(result.error);
  }
  return (
    <div className="my-2 rounded-2xl bg-slate-50 px-5 py-3 text-sm dark:bg-slate-800/60">
      <ul>
        {maps.map((m) => (
          <li key={m.id} className={row}>
            <span className="min-w-0 truncate text-slate-700 dark:text-slate-200">{m.title}</span>
            <button type="button" onClick={() => addMap(m.id)} className={`${textButton} shrink-0`}>
              add, it's on this computer
            </button>
          </li>
        ))}
        {regions.map((r) => (
          <li key={r.id} className={row}>
            <span className="min-w-0 truncate text-slate-700 dark:text-slate-200">{r.name}</span>
            <button type="button" disabled={Boolean(busy)} onClick={() => addRegion(r)} className={`${textButton} shrink-0`}>
              {busy === r.id ? "one moment" : `add, ${formatSize(r.size)}`}
            </button>
          </li>
        ))}
        <li className={row}>
          <span className="min-w-0 text-slate-700 dark:text-slate-200">any other area{route ? `, for example around ${route.title}` : ""}</span>
          <button
            type="button"
            onClick={() => go(`fjord://atlas?${new URLSearchParams({ pack: pack.id, ...(route ? { route: route.id } : {}) })}`)}
            className={`${textButton} shrink-0`}
          >
            make a map with Atlas
          </button>
        </li>
      </ul>
    </div>
  );
}

function LibraryPicker({ items, onAdd, onClose }: { items: LibraryItem[]; onAdd: (ids: string[]) => Promise<unknown> | undefined; onClose: () => void }) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState("");
  const shown = items.filter((i) => i.title.toLowerCase().includes(filter.trim().toLowerCase()));
  return (
    <section aria-label="add from the library" className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/60">
      {items.length === 0 ? (
        <p className={`flex justify-between px-2 text-sm ${muted}`}>
          everything in the library is already in this pack
          <button type="button" onClick={onClose} className={textButton}>
            close
          </button>
        </p>
      ) : (
        <>
          {items.length > 8 && <input autoFocus value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="search the library" aria-label="search the library" className={`${field} mb-2 w-full`} />}
          <ul className="max-h-72 space-y-1 overflow-y-auto">
            {shown.map((item) => (
              <li key={item.id}>
                <label className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-white dark:hover:bg-slate-900">
                  <input
                    type="checkbox"
                    checked={picked.has(item.id)}
                    onChange={() => {
                      const next = new Set(picked);
                      if (!next.delete(item.id)) next.add(item.id);
                      setPicked(next);
                    }}
                    className="h-4 w-4 accent-(--accent)"
                  />
                  <span className="truncate text-slate-700 dark:text-slate-200">{item.title}</span>
                  <span className={`ml-auto shrink-0 text-sm ${muted}`}>{KIND_LABEL[item.kind]}</span>
                </label>
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-4 pt-3">
            <button type="button" onClick={onClose} className={`rounded text-sm hover:underline ${muted} ${ring}`}>
              cancel
            </button>
            <button
              type="button"
              disabled={picked.size === 0}
              onClick={async () => {
                await onAdd([...picked]);
                onClose();
              }}
              className={primary}
            >
              add {picked.size || ""}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
