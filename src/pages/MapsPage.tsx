import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Download, Loader2, Maximize, Minus, Plus, Upload, WifiOff, X } from "lucide-react";
import type { FjordMapHandle } from "../browser/maps/FjordMap.tsx";
import type { LibraryItem, RouteData, TripPack } from "../browser/types.ts";
import type { MapRegion, RouteCoverage } from "../electron.d.ts";
import { formatSize } from "./usePacks.ts";
import { go, useTitle } from "./usePage.ts";
import { useAppState } from "../fjordranger/appState.ts";

const FjordMap = lazy(() => import("../browser/maps/FjordMap.tsx"));

type Meta = {
  format?: string;
  tileType?: string;
  bounds?: number[];
  minzoom?: number;
  maxzoom?: number;
  attribution?: string;
  dataDate?: string;
  error?: string;
  regionId?: string;
};

const meta = (item: LibraryItem | null | undefined) => (item?.meta ?? {}) as Meta;
const usableMap = (m: LibraryItem) => m.available && !meta(m).error && Array.isArray(meta(m).bounds);
const pct = (x: number) => `${Math.max(1, Math.min(99, Math.floor(x * 100)))}%`;

function areaText(b?: number[]) {
  if (!b) return "";
  const mid = ((b[1] + b[3]) / 2) * (Math.PI / 180);
  const w = Math.round((b[2] - b[0]) * 111.32 * Math.cos(mid));
  const h = Math.round((b[3] - b[1]) * 110.57);
  return `about ${w} × ${h} km`;
}

const dateText = (iso?: string) => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "");

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent)";
const select = `w-full rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 outline-none transition-colors duration-150 focus:border-(--accent) dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100`;
const textButton = `rounded text-sm text-(--accent) transition-colors duration-150 hover:underline disabled:opacity-50 ${ring}`;
const quietButton = `rounded text-sm text-slate-400 transition-colors duration-150 hover:text-slate-700 dark:hover:text-slate-200 ${ring}`;
const control = `flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition-colors duration-150 hover:border-slate-400 hover:text-slate-900 ${ring}`;
const muted = "text-slate-500 dark:text-slate-400";
const warn = "text-amber-700 dark:text-amber-400";

// fjord://maps — offline maps with a route on top. ?item=<map or route id>, ?pack=<trip pack id>
export default function MapsPage() {
  const bridge = window.electron;
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const packId = params.get("pack");
  const offroad = useAppState().mode === "offroad";
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [regions, setRegions] = useState<MapRegion[]>([]);
  const [pack, setPack] = useState<TripPack | null>(null);
  const [mapId, setMapId] = useState<string | null>(null);
  const [routeId, setRouteId] = useState<string | null>(null);
  const [route, setRoute] = useState<RouteData | null>(null);
  const [coverage, setCoverage] = useState<RouteCoverage | null>(null);
  // every candidate map for the route, most coverage first (picks the map to show)
  const [ranking, setRanking] = useState<RouteCoverage | null>(null);
  // on short windows the map comes first: the panel starts folded (one click opens it)
  const [panelOpen, setPanelOpen] = useState(() => window.innerHeight >= 560);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [notice, setNotice] = useState("");
  const [mapError, setMapError] = useState("");
  const handle = useRef<FjordMapHandle>(null);
  const chosen = useRef(false);
  // once someone picks a map themselves, the best-map choice no longer switches it
  const picked = useRef(false);
  useTitle("maps");

  // library maps and routes, offered regions, and the trip pack (if opened from one)
  useEffect(() => {
    const load = () => bridge?.library?.list().then(setItems);
    const loadPack = () => packId && bridge?.packs?.get?.(packId).then((p) => setPack(p ?? null));
    load();
    loadPack();
    bridge?.maps?.regions().then(setRegions);
    const offData = bridge?.library?.onChanged((change) => {
      if (change.kind === "library") load();
      if (change.kind === "packs" || change.kind === "library") loadPack();
    });
    const offMaps = bridge?.maps?.onChanged((list) => {
      setRegions(list);
      load();
    });
    return () => {
      offData?.();
      offMaps?.();
    };
  }, [bridge, packId]);

  const inPack = (i: LibraryItem) => !pack || pack.items.includes(i.id);
  const mapItems = (items ?? []).filter((i) => i.kind === "map" && inPack(i));
  const routeItems = (items ?? []).filter((i) => i.kind === "route" && inPack(i));
  const candidates = mapItems.filter(usableMap);
  const map = mapItems.find((m) => m.id === mapId) ?? null;
  const routeItem = routeItems.find((r) => r.id === routeId) ?? null;

  // first choice: what the address asks for, otherwise the pack's first route
  useEffect(() => {
    if (!items || chosen.current || (packId && !pack)) return;
    chosen.current = true;
    const asked = items.find((i) => i.id === params.get("item"));
    let r = asked?.kind === "route" ? asked : null;
    if (!r && pack) r = items.find((i) => i.kind === "route" && pack.items.includes(i.id)) ?? null;
    const m = asked?.kind === "map" ? asked : null;
    if (m) picked.current = true;
    const fallback = candidates.find((x) => meta(x).regionId) ?? candidates[0] ?? mapItems[0] ?? null;
    setMapId((m ?? fallback)?.id ?? null);
    setRouteId(r?.id ?? null);
  }, [items, pack]);

  // a map that left the list (removed from the pack, deleted): show another one
  useEffect(() => {
    if (items && mapId && !map) setMapId(candidates[0]?.id ?? mapItems[0]?.id ?? null);
  }, [items, pack, mapId]);

  // the route's line (segments kept apart)
  useEffect(() => {
    setRoute(null);
    if (!routeId) return;
    bridge?.library?.route(routeId).then((data) => setRoute(data ?? null));
  }, [routeId]);

  // which map has the most of this route, from the tiles really in each file
  const candidateKey = candidates.map((m) => `${m.id}:${m.size}`).join(",");
  useEffect(() => {
    setRanking(null);
    if (!routeId || candidates.length === 0) return;
    let live = true;
    bridge?.maps?.coverage(routeId, candidates.map((m) => m.id)).then((c) => {
      if (!live || !c) return;
      setRanking(c);
      if (!picked.current && c.best) setMapId(c.best);
    });
    return () => {
      live = false;
    };
  }, [routeId, candidateKey]);

  // which parts of the route the shown map has (its gaps are drawn dashed)
  useEffect(() => {
    setCoverage(null);
    if (!routeId || !map || !usableMap(map)) return;
    let live = true;
    bridge?.maps?.coverage(routeId, [map.id]).then((c) => live && setCoverage(c));
    return () => {
      live = false;
    };
  }, [routeId, map?.id, map?.size]);

  useEffect(() => {
    setConfirmDelete(false);
    setMapError("");
  }, [mapId]);

  const parts = route?.parts?.length ? route.parts : route?.line?.length ? [route.line] : null;
  const gaps = map && usableMap(map) ? coverage?.gaps ?? [] : [];

  // what can still be added: offered regions, and (in a pack) maps already on this computer
  const regionRows = regions.filter((r) => (pack ? !(r.status === "installed" && r.itemId && pack.items.includes(r.itemId)) : r.status !== "installed"));
  const regionItemIds = new Set(regions.map((r) => r.itemId).filter(Boolean));
  const elsewhere = pack ? (items ?? []).filter((i) => i.kind === "map" && !inPack(i) && usableMap(i) && !regionItemIds.has(i.id)) : [];

  function show(id: string) {
    picked.current = true;
    setMapId(id);
  }

  /** in a pack: put library items into it, then show the new map */
  async function addToPack(ids: string[]) {
    if (!pack || ids.length === 0) return;
    const updated = await bridge?.packs?.addItems?.(pack.id, ids);
    if (updated) setPack(updated);
  }

  async function addRegion(region: MapRegion) {
    setNotice("");
    const result = await bridge?.maps?.install(region.id);
    if (!result) return;
    if (!result.ok) {
      if (result.error !== "cancelled") setNotice(result.error);
      return;
    }
    await addToPack([result.item.id]);
    setItems((await bridge?.library?.list()) ?? items);
    show(result.item.id);
  }

  async function addExisting(item: LibraryItem) {
    await addToPack([item.id]);
    show(item.id);
  }

  async function importFile() {
    setNotice("");
    // inside a pack the files also go into the pack
    const result = pack ? await bridge?.packs?.addFiles?.(pack.id) : await bridge?.library?.importFiles();
    if (!result) return;
    if (pack) {
      const updated = await bridge?.packs?.get?.(pack.id);
      if (updated) setPack(updated);
    }
    setItems((await bridge?.library?.list()) ?? items);
    const addedMap = result.added.find((i) => i.kind === "map");
    const addedRoute = result.added.find((i) => i.kind === "route");
    if (addedMap) show(addedMap.id);
    if (addedRoute) {
      if (!addedMap) picked.current = false;
      setRouteId(addedRoute.id);
    }
    if (result.failed.length) setNotice(result.failed.map((f) => `${f.file}: ${f.error}`).join(". "));
  }

  /** only out of this pack; the file stays on this computer */
  async function removeFromPack() {
    if (!pack || !map) return;
    const updated = await bridge?.packs?.removeItem?.(pack.id, map.id);
    if (updated) setPack(updated);
  }

  async function deleteMap() {
    if (!map) return;
    await bridge?.library?.remove(map.id);
    setConfirmDelete(false);
    setItems((await bridge?.library?.list()) ?? items);
    if (pack) {
      const updated = await bridge?.packs?.get?.(pack.id);
      if (updated) setPack(updated);
    }
  }

  const m = meta(map);
  const routeMeta = meta(routeItem) as Meta & { km?: number };
  const attribution = map && !m.error ? m.attribution || "map data: see the map file" : "";
  const titleOf = (id: string) => mapItems.find((x) => x.id === id)?.title ?? "another map";
  // other maps here with more of the route than the one shown
  const better = (ranking?.maps ?? []).filter((r) => r.mapId !== map?.id && r.covered > (coverage?.covered ?? 0));

  if (items === null) return <main className="flex-1 bg-[#ece8df]" />;

  return (
    <main className="relative flex-1 overflow-hidden bg-[#ece8df]" style={{ minHeight: "100vh" }}>
      <Suspense fallback={<p className={`absolute inset-0 flex items-center justify-center text-sm ${muted}`}>loading the map</p>}>
        <FjordMap ref={handle} map={map && usableMap(map) ? map : null} route={parts} gaps={gaps} onError={setMapError} />
      </Suspense>

      {/* the panel: which map, which route, adding maps */}
      <aside
        className="absolute left-4 top-4 z-10 flex max-h-[calc(100%-4.5rem)] w-[340px] max-w-[calc(100%-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-700 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        aria-label="maps"
      >
        <div className="flex items-start justify-between gap-3 px-5 pb-1 pt-4">
          <div className="min-w-0">
            {pack && (
              <button type="button" onClick={() => go(`fjord://packs/${pack.id}`)} className={`mb-1 block max-w-full truncate rounded text-left text-xs text-slate-400 hover:text-(--accent) ${ring}`}>
                {pack.name}
              </button>
            )}
            <h1 className="font-serif text-2xl leading-tight text-slate-900 [overflow-wrap:anywhere] dark:text-slate-100">{map ? map.title : routeItem ? routeItem.title : "maps"}</h1>
          </div>
          <button
            type="button"
            onClick={() => setPanelOpen((v) => !v)}
            aria-expanded={panelOpen}
            aria-label={panelOpen ? "hide details" : "show details"}
            className={`mt-1 shrink-0 rounded-full p-1.5 text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 ${ring}`}
          >
            {panelOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        </div>

        {panelOpen && (
          <div className="flex flex-col gap-5 overflow-y-auto px-5 pb-5 pt-2 text-sm">
            {/* the map */}
            {map ? (
              <section className="flex flex-col gap-1" aria-label="map">
                {m.error ? (
                  <p className={warn}>{m.error}</p>
                ) : !map.available ? (
                  <p className={warn}>the map file is missing</p>
                ) : (
                  <>
                    <p className={muted}>{[formatSize(map.size), m.maxzoom !== undefined ? `zoom ${m.minzoom ?? 0}–${m.maxzoom}` : "", areaText(m.bounds)].filter(Boolean).join(" · ")}</p>
                    <p className={`flex items-center gap-1.5 ${muted}`}>
                      <WifiOff size={13} aria-hidden /> works offline{m.dataDate ? ` · data from ${dateText(m.dataDate)}` : ""}
                    </p>
                  </>
                )}
                {mapItems.length > 1 && (
                  <select value={map.id} onChange={(e) => show(e.target.value)} aria-label="map" className={`${select} mt-2`}>
                    {mapItems.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.title}
                        {usableMap(x) ? "" : " (can't be shown)"}
                      </option>
                    ))}
                  </select>
                )}
                {mapError && <p className={warn}>part of the map couldn't be drawn: {mapError}</p>}
              </section>
            ) : (
              <p className={muted}>{mapItems.length ? "choose a map" : pack ? "this pack has no map yet. add one below." : "no offline map on this computer yet. add one below."}</p>
            )}

            {/* the route */}
            {routeItems.length > 0 && (
              <section className="flex flex-col gap-1" aria-label="route">
                <select
                  value={routeId ?? ""}
                  onChange={(e) => {
                    picked.current = false;
                    setRouteId(e.target.value || null);
                  }}
                  aria-label="route"
                  className={`${select} mb-1`}
                >
                  <option value="">no route</option>
                  {routeItems.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title}
                    </option>
                  ))}
                </select>
                {routeItem && route && (
                  <>
                    <p className={muted}>
                      {[`${route.km} km`, route.ascent ? `${route.ascent} m climb` : "", route.waypoints.length ? `${route.waypoints.length} waypoint${route.waypoints.length === 1 ? "" : "s"}` : ""]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <CoverageLine map={map} coverage={coverage} />
                    {coverage && better.length > 0 && (
                      <p className={muted}>
                        more of it is on{" "}
                        {better.map((b, i) => (
                          <span key={b.mapId}>
                            {i > 0 && ", "}
                            <button type="button" onClick={() => show(b.mapId)} className={textButton}>
                              {titleOf(b.mapId)}
                            </button>{" "}
                            ({b.covered >= 1 ? "all" : pct(b.covered)})
                          </span>
                        ))}
                      </p>
                    )}
                    {ranking && ranking.covered < 1 && ranking.together > ranking.covered && (
                      <p className={muted}>together the maps here have {ranking.together >= 1 ? "all" : pct(ranking.together)} of it, but they're shown one at a time.</p>
                    )}
                  </>
                )}
                {routeItem && routeMeta.error && <p className={warn}>{String(routeMeta.error)}</p>}
                <p className="text-xs text-slate-400 dark:text-slate-500">for planning. no live position or turn-by-turn directions.</p>
              </section>
            )}

            {/* adding maps */}
            <section className="flex flex-col gap-3 border-t border-slate-100 pt-4 dark:border-slate-800" aria-label="add a map">
              {regionRows.map((region) => (
                <RegionRow key={region.id} region={region} inPackMode={Boolean(pack)} onAdd={() => addRegion(region)} />
              ))}
              {elsewhere.length > 3 ? (
                <ElsewherePicker maps={elsewhere} onAdd={addExisting} />
              ) : (
                elsewhere.map((item) => (
                  <div key={item.id} className="flex items-baseline justify-between gap-3">
                    <p className="min-w-0 truncate">{item.title}</p>
                    <button type="button" onClick={() => addExisting(item)} className={`${textButton} shrink-0`}>
                      add to this pack
                    </button>
                  </div>
                ))
              )}
              <div className="flex flex-col gap-1">
                <button type="button" onClick={importFile} className={`flex items-center gap-2 self-start ${quietButton} text-slate-500 hover:text-(--accent)`}>
                  <Upload size={14} aria-hidden /> {pack ? "import a map or route into this pack" : "import a map or route"}
                </button>
                <p className="text-xs text-slate-400 dark:text-slate-500">.pmtiles or .mbtiles maps, .gpx routes. a saved map web page is only a picture.</p>
              </div>
              {offroad && (
                <button
                  type="button"
                  onClick={() => go(`fjord://atlas${pack ? `?${new URLSearchParams({ pack: pack.id, ...(routeItem ? { route: routeItem.id } : {}) })}` : ""}`)}
                  className={`${textButton} self-start`}
                >
                  create a map with Atlas
                </button>
              )}
              {notice && <p className={warn}>{notice}</p>}
              {map && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  {confirmDelete ? (
                    <>
                      <span className={muted}>{pack ? "delete it from this computer and every pack?" : "delete this map from this computer?"}</span>
                      <button type="button" onClick={deleteMap} className={`rounded text-sm text-red-600 hover:underline ${ring}`}>
                        delete
                      </button>
                      <button type="button" onClick={() => setConfirmDelete(false)} className={quietButton}>
                        keep
                      </button>
                    </>
                  ) : (
                    <>
                      {pack && (
                        <button type="button" onClick={removeFromPack} className={quietButton}>
                          remove from this pack
                        </button>
                      )}
                      <button type="button" onClick={() => setConfirmDelete(true)} className={`${quietButton} hover:text-red-600`}>
                        {pack ? "delete from this computer" : "delete this map"}
                      </button>
                    </>
                  )}
                </div>
              )}
            </section>
          </div>
        )}
      </aside>

      {/* zoom and fit */}
      <div className="absolute bottom-10 right-4 z-10 flex flex-col gap-2">
        <button type="button" onClick={() => handle.current?.zoomIn()} aria-label="zoom in" title="zoom in" className={control}>
          <Plus size={17} />
        </button>
        <button type="button" onClick={() => handle.current?.zoomOut()} aria-label="zoom out" title="zoom out" className={control}>
          <Minus size={17} />
        </button>
        <button type="button" onClick={() => handle.current?.fit()} aria-label={route ? "fit to route" : "show the whole map"} title={route ? "fit to route" : "show the whole map"} className={control}>
          <Maximize size={16} />
        </button>
      </div>

      {/* credits stay visible (openstreetmap's odbl asks for them) */}
      {attribution && (
        <p className="absolute bottom-2 right-4 z-10 max-w-[calc(100%-2rem)] truncate rounded-full bg-white/85 px-3 py-0.5 text-[11px] text-slate-600">
          <a href="https://www.openstreetmap.org/copyright" className="hover:underline">
            {attribution}
          </a>
          {m.format === "pmtiles" && m.tileType === "mvt" ? (
            <>
              {" · "}
              <a href="https://protomaps.com" className="hover:underline">
                protomaps
              </a>
            </>
          ) : null}
        </p>
      )}
    </main>
  );
}

function CoverageLine({ map, coverage }: { map: LibraryItem | null; coverage: RouteCoverage | null }) {
  if (!map || !usableMap(map)) return <p className={warn}>no offline map is shown for this route, only its line</p>;
  if (!coverage) {
    return (
      <p className="flex items-center gap-1.5 text-slate-400">
        <Loader2 size={13} className="animate-spin" aria-hidden /> checking the map along the route
      </p>
    );
  }
  const first = coverage.maps[0];
  const bad = (first?.damaged ?? 0) > 0 ? "damaged" : (first?.unsupported ?? 0) > 0 ? "webp, which isn't supported yet" : "";
  if (coverage.covered >= 1) return <p className="text-slate-600 dark:text-slate-300">the whole route is on this map</p>;
  if (coverage.covered <= 0) return <p className={warn}>{bad ? `this map's tiles along the route are ${bad}` : "this route is outside this map"}</p>;
  return (
    <p className={warn}>
      {pct(coverage.covered)} of the route is on this map; the dashed part isn't{bad ? ` (some tiles there are ${bad})` : ""}
    </p>
  );
}

/** many maps on this computer that aren't in the pack: one picker instead of a long list */
function ElsewherePicker({ maps, onAdd }: { maps: LibraryItem[]; onAdd: (item: LibraryItem) => void }) {
  const [chosen, setChosen] = useState("");
  const item = maps.find((x) => x.id === chosen);
  return (
    <div className="flex items-center gap-3">
      <select value={chosen} onChange={(e) => setChosen(e.target.value)} aria-label="a map on this computer" className={`${select} min-w-0 flex-1`}>
        <option value="">a map on this computer</option>
        {maps.map((x) => (
          <option key={x.id} value={x.id}>
            {x.title}
          </option>
        ))}
      </select>
      <button type="button" onClick={() => item && onAdd(item)} disabled={!item} className={`${textButton} shrink-0`}>
        add to this pack
      </button>
    </div>
  );
}

function RegionRow({ region, inPackMode, onAdd }: { region: MapRegion; inPackMode: boolean; onAdd: () => void }) {
  const maps = window.electron?.maps;
  const busy = region.status === "downloading" || region.status === "installing";
  const progress = region.size ? Math.min(100, (region.received / region.size) * 100) : 0;
  const label = region.status === "installed" ? "add to this pack" : region.status === "failed" || region.status === "cancelled" ? "try again" : "add";
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 truncate text-slate-700 dark:text-slate-200">{region.name}</p>
        {busy ? (
          <span className="flex shrink-0 items-center gap-2 text-slate-400" aria-live="polite">
            <Loader2 size={13} className="animate-spin" aria-hidden />
            {region.status === "installing" ? "adding" : `${Math.round(progress)}%`}
            {region.status === "downloading" && (
              <button type="button" onClick={() => maps?.cancel(region.id)} aria-label="cancel" className={`rounded-full p-0.5 hover:text-red-600 ${ring}`}>
                <X size={13} />
              </button>
            )}
          </span>
        ) : (
          <button type="button" onClick={onAdd} className={`${textButton} flex shrink-0 items-center gap-1`}>
            {region.status !== "installed" && <Download size={13} aria-hidden />} {label}
          </button>
        )}
      </div>
      <p className="text-xs text-slate-400 dark:text-slate-500">
        {region.status === "installed" && inPackMode
          ? "already on this computer"
          : [formatSize(region.size), region.source === "bundled" ? "included, no download" : "downloaded once", region.dataDate ? `data from ${dateText(region.dataDate)}` : ""].filter(Boolean).join(" · ")}
      </p>
      {region.status === "downloading" && (
        <div className="h-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" role="progressbar" aria-label={`${region.name} download`} aria-valuenow={Math.round(progress)}>
          <div className="h-full bg-slate-500 transition-[width] duration-300" style={{ width: `${progress}%` }} />
        </div>
      )}
      {region.status === "failed" && region.error && <p className={`text-xs ${warn}`}>{region.error}</p>}
    </div>
  );
}
