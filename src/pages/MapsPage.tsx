import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Download, Loader2, Maximize, Minus, Plus, Upload, WifiOff, X } from "lucide-react";
import type { FjordMapHandle } from "../browser/maps/FjordMap.tsx";
import type { LibraryItem, RouteData, TripPack } from "../browser/types.ts";
import type { MapRegion, RouteCoverage } from "../electron.d.ts";
import { formatSize } from "./usePacks.ts";
import { go, useTitle } from "./usePage.ts";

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

const contains = (a: number[], b: number[]) => a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3];

function areaText(b?: number[]) {
  if (!b) return "";
  const mid = ((b[1] + b[3]) / 2) * (Math.PI / 180);
  const w = Math.round((b[2] - b[0]) * 111.32 * Math.cos(mid));
  const h = Math.round((b[3] - b[1]) * 110.57);
  return `about ${w} × ${h} km`;
}

const dateText = (iso?: string) => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "");

const select =
  "w-full rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 outline-none transition-colors duration-150 focus:border-(--accent) dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";
const textButton = "text-sm text-(--accent) transition-colors duration-150 hover:underline disabled:opacity-50";
const control =
  "flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition-colors duration-150 hover:border-slate-400 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-slate-700";

// fjord://maps — offline maps with a route on top. ?item=<map or route id>, ?pack=<trip pack id>
export default function MapsPage() {
  const bridge = window.electron;
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [regions, setRegions] = useState<MapRegion[]>([]);
  const [pack, setPack] = useState<TripPack | null>(null);
  const [mapId, setMapId] = useState<string | null>(null);
  const [routeId, setRouteId] = useState<string | null>(null);
  const [route, setRoute] = useState<RouteData | null>(null);
  const [coverage, setCoverage] = useState<RouteCoverage | null>(null);
  // on short windows the map comes first: the panel starts folded (one click opens it)
  const [panelOpen, setPanelOpen] = useState(() => window.innerHeight >= 560);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [notice, setNotice] = useState("");
  const [mapError, setMapError] = useState("");
  const handle = useRef<FjordMapHandle>(null);
  const chosen = useRef(false);
  useTitle("maps");

  // library maps and routes, offered regions, and the trip pack (if opened from one)
  useEffect(() => {
    const load = () => bridge?.library?.list().then(setItems);
    load();
    bridge?.maps?.regions().then(setRegions);
    const packId = params.get("pack");
    if (packId) bridge?.packs?.get?.(packId).then((p) => setPack(p ?? null));
    const offLibrary = bridge?.library?.onChanged((change) => change.kind === "library" && load());
    const offMaps = bridge?.maps?.onChanged((list) => {
      setRegions(list);
      load();
    });
    return () => {
      offLibrary?.();
      offMaps?.();
    };
  }, [bridge, params]);

  const inPack = (i: LibraryItem) => !pack || pack.items.includes(i.id);
  const mapItems = (items ?? []).filter((i) => i.kind === "map" && inPack(i));
  const routeItems = (items ?? []).filter((i) => i.kind === "route" && inPack(i));
  const map = mapItems.find((m) => m.id === mapId) ?? null;
  const routeItem = routeItems.find((r) => r.id === routeId) ?? null;

  // first choice: what the address asks for; a route gets the map that covers it
  useEffect(() => {
    if (!items || chosen.current || (params.get("pack") && !pack)) return;
    chosen.current = true;
    const wanted = params.get("item");
    const asked = items.find((i) => i.id === wanted);
    const maps = items.filter((i) => i.kind === "map" && inPack(i));
    const usable = maps.filter(usableMap);
    let r = asked?.kind === "route" ? asked : null;
    if (!r && pack) r = items.find((i) => i.kind === "route" && pack.items.includes(i.id)) ?? null;
    let m = asked?.kind === "map" ? asked : null;
    if (!m && r && Array.isArray(meta(r).bounds)) m = usable.find((x) => contains(meta(x).bounds!, meta(r!).bounds!)) ?? null;
    m ??= usable.find((x) => meta(x).regionId) ?? usable[0] ?? maps[0] ?? null;
    setMapId(m?.id ?? null);
    setRouteId(r?.id ?? null);
  }, [items, pack]);

  // the route's line (segments kept apart)
  useEffect(() => {
    setRoute(null);
    if (!routeId) return;
    bridge?.library?.route(routeId).then((data) => setRoute(data ?? null));
  }, [routeId]);

  // which parts of the route this map really has (from its tiles, not its declared area)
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
  const notInstalled = regions.filter((r) => r.status !== "installed");

  async function addRegion(region: MapRegion) {
    setNotice("");
    const result = await bridge?.maps?.install(region.id);
    if (result?.ok) {
      setMapId(result.item.id);
      bridge?.library?.list().then(setItems);
    }
  }

  async function importFile() {
    setNotice("");
    const result = await bridge?.library?.importFiles();
    if (!result) return;
    const added = result.added.find((i) => i.kind === "map") ?? result.added.find((i) => i.kind === "route");
    if (added?.kind === "map") setMapId(added.id);
    if (added?.kind === "route") setRouteId(added.id);
    if (result.failed.length) setNotice(result.failed.map((f) => `${f.file}: ${f.error}`).join(". "));
    bridge?.library?.list().then(setItems);
  }

  async function deleteMap() {
    if (!map) return;
    await bridge?.library?.remove(map.id);
    setMapId(null);
    setConfirmDelete(false);
    const list = await bridge?.library?.list();
    if (list) {
      setItems(list);
      setMapId(list.find((i) => i.kind === "map" && inPack(i) && usableMap(i))?.id ?? null);
    }
  }

  const m = meta(map);
  const routeMeta = meta(routeItem) as Meta & { km?: number };
  const attribution = map && !m.error ? m.attribution || "map data: see the map file" : "";

  if (items === null) return <main className="flex-1 bg-[#ece8df]" />;

  return (
    <main className="relative flex-1 overflow-hidden bg-[#ece8df]" style={{ minHeight: "100vh" }}>
      <Suspense fallback={null}>
        <FjordMap ref={handle} map={map && usableMap(map) ? map : null} route={parts} gaps={gaps} onError={setMapError} />
      </Suspense>

      {/* the panel: which map, which route, adding maps */}
      <aside
        className="absolute left-4 top-4 z-10 flex max-h-[calc(100%-2rem)] w-[340px] max-w-[calc(100%-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-700 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        aria-label="maps"
      >
        <div className="flex items-start justify-between gap-3 px-5 pb-1 pt-4">
          <div className="min-w-0">
            {pack && (
              <button type="button" onClick={() => go(`fjord://packs/${pack.id}`)} className="mb-1 block max-w-full truncate text-left text-xs text-slate-400 hover:text-(--accent)">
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
            className="mt-1 shrink-0 rounded-full p-1.5 text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            {panelOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        </div>

        {panelOpen && (
          <div className="flex flex-col gap-5 overflow-y-auto px-5 pb-5 pt-2 text-sm">
            {/* the map */}
            {map ? (
              <section className="flex flex-col gap-1.5">
                {m.error ? (
                  <p className="text-amber-700 dark:text-amber-400">{m.error}</p>
                ) : !map.available ? (
                  <p className="text-amber-700 dark:text-amber-400">the map file is missing</p>
                ) : (
                  <>
                    {m.dataDate && <p className="text-slate-500 dark:text-slate-400">openstreetmap data from {dateText(m.dataDate)}</p>}
                    <p className="text-slate-500 dark:text-slate-400">
                      {[formatSize(map.size), m.maxzoom !== undefined ? `zoom ${m.minzoom ?? 0} to ${m.maxzoom}` : "", areaText(m.bounds)].filter(Boolean).join(" · ")}
                    </p>
                    <p className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                      <WifiOff size={13} /> on this computer, works offline
                    </p>
                  </>
                )}
                {mapItems.length > 1 && (
                  <select value={map.id} onChange={(e) => setMapId(e.target.value)} aria-label="map" className={`${select} mt-1`}>
                    {mapItems.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.title}
                        {usableMap(x) ? "" : " (can't be shown)"}
                      </option>
                    ))}
                  </select>
                )}
                {mapError && <p className="text-amber-700 dark:text-amber-400">part of the map couldn't be drawn: {mapError}</p>}
              </section>
            ) : (
              <p className="text-slate-500 dark:text-slate-400">
                {mapItems.length ? "choose a map" : "there's no offline map on this computer yet. add one below, then it works without internet."}
              </p>
            )}

            {/* the route */}
            {routeItems.length > 0 && (
              <section className="flex flex-col gap-1.5">
                <select value={routeId ?? ""} onChange={(e) => setRouteId(e.target.value || null)} aria-label="route" className={select}>
                  <option value="">no route</option>
                  {routeItems.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title}
                    </option>
                  ))}
                </select>
                {routeItem && route && (
                  <>
                    <p className="text-slate-500 dark:text-slate-400">
                      {[`${route.km} km`, route.ascent ? `${route.ascent} m climb` : "", route.waypoints.length ? `${route.waypoints.length} waypoint${route.waypoints.length === 1 ? "" : "s"}` : ""]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <CoverageLine map={map} coverage={coverage} />
                  </>
                )}
                {routeItem && routeMeta.error && <p className="text-amber-700 dark:text-amber-400">{String(routeMeta.error)}</p>}
                <p className="text-xs text-slate-400 dark:text-slate-500">for planning and reference. no live position, no turn-by-turn navigation.</p>
              </section>
            )}

            {/* adding maps */}
            <section className="flex flex-col gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
              {notInstalled.map((region) => (
                <RegionRow key={region.id} region={region} onAdd={() => addRegion(region)} />
              ))}
              <button type="button" onClick={importFile} className="flex items-center gap-2 self-start text-sm text-slate-500 transition-colors duration-150 hover:text-(--accent) dark:text-slate-400">
                <Upload size={14} /> import a map or route file
              </button>
              <p className="text-xs text-slate-400 dark:text-slate-500">
                maps: .pmtiles (protomaps) or .mbtiles with picture tiles. routes: .gpx. a map page saved from a website is only a picture of that page; an interactive map needs its own map file.
              </p>
              {notice && <p className="text-amber-700 dark:text-amber-400">{notice}</p>}
              {map && (
                <div className="flex items-center gap-3">
                  {confirmDelete ? (
                    <>
                      <span className="text-slate-500">delete this map from this computer?</span>
                      <button type="button" onClick={deleteMap} className="text-sm text-red-600 hover:underline">
                        delete
                      </button>
                      <button type="button" onClick={() => setConfirmDelete(false)} className="text-sm text-slate-400 hover:underline">
                        keep
                      </button>
                    </>
                  ) : (
                    <button type="button" onClick={() => setConfirmDelete(true)} className="text-sm text-slate-400 transition-colors duration-150 hover:text-red-600">
                      delete this map
                    </button>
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
        <p className="absolute bottom-2 right-4 z-10 rounded-full bg-white/85 px-3 py-0.5 text-[11px] text-slate-600">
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
  if (!map || !usableMap(map)) return <p className="text-amber-700 dark:text-amber-400">no offline map is shown for this route, only its line</p>;
  if (!coverage) {
    return (
      <p className="flex items-center gap-1.5 text-slate-400">
        <Loader2 size={13} className="animate-spin" /> checking the map along the route
      </p>
    );
  }
  if (coverage.covered >= 1) return <p className="text-slate-600 dark:text-slate-300">the whole route is on this map</p>;
  if (coverage.covered <= 0) return <p className="text-amber-700 dark:text-amber-400">this route is outside this map</p>;
  const pct = Math.max(1, Math.min(99, Math.floor(coverage.covered * 100)));
  return <p className="text-amber-700 dark:text-amber-400">only {pct}% of the route is on this map; the dashed part has no map</p>;
}

function RegionRow({ region, onAdd }: { region: MapRegion; onAdd: () => void }) {
  const maps = window.electron?.maps;
  const busy = region.status === "downloading" || region.status === "installing";
  const progress = region.size ? Math.min(100, (region.received / region.size) * 100) : 0;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 truncate text-slate-700 dark:text-slate-200">{region.name}</p>
        {busy ? (
          <span className="flex shrink-0 items-center gap-2 text-slate-400">
            <Loader2 size={13} className="animate-spin" />
            {region.status === "installing" ? "adding" : `${Math.round(progress)}%`}
            {region.status === "downloading" && (
              <button type="button" onClick={() => maps?.cancel(region.id)} aria-label="cancel" className="rounded-full p-0.5 hover:text-red-600">
                <X size={13} />
              </button>
            )}
          </span>
        ) : (
          <button type="button" onClick={onAdd} className={`${textButton} flex shrink-0 items-center gap-1`}>
            <Download size={13} /> {region.status === "failed" || region.status === "cancelled" ? "try again" : "add"}
          </button>
        )}
      </div>
      <p className="text-xs text-slate-400 dark:text-slate-500">
        {[formatSize(region.size), region.source === "bundled" ? "comes with fjord ranger, no download needed" : "downloaded once", region.dataDate ? `data from ${dateText(region.dataDate)}` : ""]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {region.status === "downloading" && (
        <div className="h-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" role="progressbar" aria-valuenow={Math.round(progress)}>
          <div className="h-full bg-slate-500 transition-[width] duration-300" style={{ width: `${progress}%` }} />
        </div>
      )}
      {region.status === "failed" && region.error && <p className="text-xs text-amber-700 dark:text-amber-400">{region.error}</p>}
    </div>
  );
}
