import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Loader2, Minus, Plus, Search, SquareDashed, WifiOff } from "lucide-react";
import type { AtlasMapHandle, AtlasView } from "../browser/maps/AtlasMap.tsx";
import { appBase } from "../browser/maps/style.ts";
import type { LibraryItem, RouteData, TripPack } from "../browser/types.ts";
import type { AtlasBox, AtlasConnection, AtlasDetail, AtlasEstimate, AtlasExisting, AtlasGateReason, AtlasJob, AtlasStatus } from "../electron.d.ts";
import { useAppState } from "../fjordranger/appState.ts";
import { formatSize } from "./usePacks.ts";
import { go, useTitle } from "./usePage.ts";

const AtlasMap = lazy(() => import("../browser/maps/AtlasMap.tsx"));

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent)";
const field = `w-full rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 outline-none transition-colors duration-150 focus:border-(--accent) dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100`;
const textButton = `rounded text-sm text-(--accent) transition-colors duration-150 hover:underline disabled:opacity-50 disabled:hover:no-underline ${ring}`;
const quietButton = `rounded text-sm text-slate-400 transition-colors duration-150 hover:text-slate-700 dark:hover:text-slate-200 ${ring}`;
const secondary = `flex items-center gap-2 rounded-full border border-slate-200 px-4 py-1.5 text-sm text-slate-600 transition-colors duration-150 hover:border-(--accent) hover:text-(--accent) disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 ${ring}`;
const primary = `rounded-full bg-(--accent) px-5 py-2 text-sm text-(--accent-contrast) transition-colors duration-150 hover:bg-(--accent-hover) disabled:opacity-40 ${ring}`;
const control = `flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition-colors duration-150 hover:border-slate-400 hover:text-slate-900 ${ring}`;
const muted = "text-slate-500 dark:text-slate-400";
const faint = "text-xs text-slate-500 dark:text-slate-400";
const warn = "text-amber-700 dark:text-amber-400";
const heading = "text-xs text-slate-500 dark:text-slate-400";

// ---------- places (natural earth, on this computer) ----------

/** [name, kind, where, west, south, east, north, rank] */
type Place = [string, string, string, number, number, number, number, number];
let placesCache: Promise<Place[]> | null = null;
const loadPlaces = () =>
  (placesCache ??= fetch(`${appBase()}/atlas/places.json`)
    .then((r) => (r.ok ? r.json() : { places: [] }))
    .then((d) => (Array.isArray(d.places) ? (d.places as Place[]) : []))
    .catch(() => []));

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function findPlaces(places: Place[], query: string) {
  const q = fold(query.trim());
  if (q.length < 2) return [];
  const starts: Place[] = [];
  const within: Place[] = [];
  for (const p of places) {
    const name = fold(p[0]);
    if (name.startsWith(q)) starts.push(p);
    else if (q.length >= 3 && name.includes(q)) within.push(p);
    if (starts.length >= 40) break;
  }
  const byRank = (a: Place, b: Place) => a[7] - b[7];
  return [...starts.sort(byRank), ...within.sort(byRank)].slice(0, 6);
}

const KM = 111.32;
function sizeOf(b: AtlasBox) {
  const mid = ((b[1] + b[3]) / 2) * (Math.PI / 180);
  return { width: (b[2] - b[0]) * KM * Math.cos(mid), height: (b[3] - b[1]) * KM };
}
const kmText = (km: number) => (km < 10 ? km.toFixed(1) : String(Math.round(km)));
const sizeText = (b: AtlasBox) => {
  const s = sizeOf(b);
  return `about ${kmText(s.width)} × ${kmText(s.height)} km`;
};
const areaKm2 = (b: AtlasBox) => {
  const s = sizeOf(b);
  return s.width * s.height;
};
const coord = (v: number, pos: string, neg: string) => `${Math.abs(v).toFixed(2)}° ${v >= 0 ? pos : neg}`;
const boundsText = (b: number[]) => `${coord(b[0], "E", "W")} to ${coord(b[2], "E", "W")}, ${coord(b[1], "N", "S")} to ${coord(b[3], "N", "S")}`;
const dateText = (iso?: string) => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : "");
const contains = (outer: number[], inner: AtlasBox) => inner[0] >= outer[0] && inner[1] >= outer[1] && inner[2] <= outer[2] && inner[3] <= outer[3];

/** a name for the area: the most prominent place in it, or the nearest town */
function suggestName(places: Place[], b: AtlasBox) {
  const area = areaKm2(b);
  const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
  let best: Place | null = null;
  let bestScore = Infinity;
  for (const p of places) {
    const px = (p[3] + p[5]) / 2, py = (p[4] + p[6]) / 2;
    const regionLike = p[1] !== "town" && p[1] !== "peak";
    if (regionLike) {
      // a region names the area only if the area is a good part of it and inside it
      const r = areaKm2([p[3], p[4], p[5], p[6]]);
      if (!(contains([p[3], p[4], p[5], p[6]], b) && area > r * 0.15)) continue;
      const score = p[7] - 2;
      if (score < bestScore) [best, bestScore] = [p, score];
      continue;
    }
    if (px < b[0] || px > b[2] || py < b[1] || py > b[3]) continue;
    // closer to the middle and more prominent is better
    const off = Math.hypot((px - cx) / (b[2] - b[0] || 1), (py - cy) / (b[3] - b[1] || 1));
    const score = p[7] + off * 4 + (p[1] === "peak" ? 1.5 : 0);
    if (score < bestScore) [best, bestScore] = [p, score];
  }
  if (best) return best[0];
  // nothing inside: the nearest town within about 30 km
  let near: Place | null = null;
  let nearKm = 30;
  for (const p of places) {
    if (p[1] !== "town") continue;
    const px = (p[3] + p[5]) / 2, py = (p[4] + p[6]) / 2;
    const d = Math.hypot((px - cx) * KM * Math.cos((cy * Math.PI) / 180), (py - cy) * KM);
    if (d < nearKm) [near, nearKm] = [p, d];
  }
  return near ? `near ${near[0]}` : "";
}

// ---------- the page ----------

// fjord://atlas — make an offline map of an area. offroad mode, normal tabs only.
// ?pack=<trip pack id> to make it for a pack, &route=<route id> to start from a route's area
export default function AtlasPage() {
  useTitle("Fjord Atlas");
  const app = useAppState();
  const bridge = window.electron;
  const [gate, setGate] = useState<AtlasGateReason | null | undefined>(undefined);

  useEffect(() => {
    let live = true;
    if (!bridge?.atlas) {
      setGate("page");
      return;
    }
    bridge.atlas.gate().then((g) => live && setGate(g.reason)).catch(() => live && setGate("page"));
    return () => {
      live = false;
    };
  }, [app.mode, app.locked]);

  if (gate === undefined) return <main className="flex-1 bg-[#ece8df]" />;
  if (gate === "mode") return <Gate reason="mode" />;
  if (gate === "private") return <Gate reason="private" offroad={app.mode === "offroad"} />;
  if (gate) return <Gate reason="page" />;
  return <Atlas />;
}

function Gate({ reason, offroad = false }: { reason: AtlasGateReason; offroad?: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <main className="flex flex-1 items-center justify-center bg-[#ece8df] px-6 py-16">
      <div className="flex w-full max-w-md flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-7 text-sm text-slate-700 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
        <h1 className="font-serif text-2xl text-slate-900 dark:text-slate-100">Fjord Atlas</h1>
        {reason === "mode" && (
          <>
            <p>Atlas makes offline maps of areas you choose, for trips without a connection. It's part of offroad mode.</p>
            <p className={muted}>Offroad mode has its own tabs. The tabs you have open here stay as they are.</p>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const ok = await window.electron?.atlas?.enterOffroad().catch(() => false);
                if (!ok) setBusy(false);
              }}
              className={`${primary} self-start`}
            >
              Turn on offroad mode
            </button>
          </>
        )}
        {reason === "private" && (
          <>
            <p>Atlas isn't available in private tabs. The maps it makes are saved to the offline library, which private tabs don't use.</p>
            {offroad && (
              <button type="button" onClick={() => window.electron?.atlas?.openNormal()} className={`${secondary} self-start`}>
                Open Atlas in a normal tab
              </button>
            )}
          </>
        )}
        {reason === "page" && <p>Atlas can't be used here.</p>}
      </div>
    </main>
  );
}

type EstimateState = { state: "idle" } | { state: "loading" } | { state: "done"; result: AtlasEstimate };

function Atlas() {
  const atlas = window.electron!.atlas!;
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const packParam = params.get("pack");
  const routeParam = params.get("route");
  const handle = useRef<AtlasMapHandle>(null);

  const [status, setStatus] = useState<AtlasStatus | null>(null);
  const [job, setJob] = useState<AtlasJob | null>(null);
  const [connection, setConnection] = useState<AtlasConnection | null>(null);
  const [pack, setPack] = useState<TripPack | null>(null);
  const [forPack, setForPack] = useState(true);
  const [routes, setRoutes] = useState<LibraryItem[]>([]);
  const [routeId, setRouteId] = useState<string>("");
  const [route, setRoute] = useState<RouteData | null>(null);
  const [places, setPlaces] = useState<Place[] | null>(null);

  const [box, setBox] = useState<AtlasBox | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [detail, setDetail] = useState<AtlasDetail>("standard");
  const [name, setName] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [sourceChoice, setSourceChoice] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<EstimateState>({ state: "idle" });
  const [confirming, setConfirming] = useState(false);
  const [startError, setStartError] = useState("");
  // is this area, at this detail, already in the library? (map: null = no)
  const [existing, setExisting] = useState<{ key: string; map: AtlasExisting | null } | null>(null);
  const [adding, setAdding] = useState(false);
  const [view, setView] = useState<AtlasView>({ kind: "overview" });
  const [query, setQuery] = useState("");
  const [panelOpen, setPanelOpen] = useState(() => window.innerHeight >= 380);
  const [mapError, setMapError] = useState("");
  const [focusHint, setFocusHint] = useState("");

  // ---------- loading ----------

  useEffect(() => {
    atlas.status().then((s) => {
      setStatus(s);
      setJob(s.job);
    });
    atlas.connection().then(setConnection).catch(() => setConnection({ ok: false, state: "unreachable" }));
    const off = atlas.onChanged(setJob);
    const offLibrary = window.electron?.library?.onChanged?.(() => atlas.status().then((s) => setStatus(s)).catch(() => {}));
    const onOnline = () => atlas.connection().then(setConnection).catch(() => {});
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOnline);
    return () => {
      off();
      offLibrary?.();
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOnline);
    };
  }, []);

  // the trip pack as it is now: it can change in another tab
  useEffect(() => {
    if (!packParam) return;
    const load = () => window.electron?.packs?.get?.(packParam).then((p) => setPack(p ?? null)).catch(() => {});
    load();
    return window.electron?.packs?.onChanged?.(load);
  }, []);

  useEffect(() => {
    window.electron?.library?.list().then((list) => {
      const r = list.filter((i) => i.kind === "route" && i.available && !(i.meta as { error?: string })?.error);
      setRoutes(r);
      if (routeParam && r.some((i) => i.id === routeParam)) setRouteId(routeParam);
    });
    loadPlaces().then(setPlaces);
  }, []);

  // a route: show it and fit the area around it, with a margin
  useEffect(() => {
    if (!routeId) {
      setRoute(null);
      return;
    }
    window.electron?.library?.route(routeId).then((data) => {
      setRoute(data);
      const pts = data?.parts?.flat() ?? data?.line ?? [];
      if (!pts.length) return;
      let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
      for (const [lat, lon] of pts) {
        w = Math.min(w, lon); e = Math.max(e, lon); s = Math.min(s, lat); n = Math.max(n, lat);
      }
      // at least 1 km around the route, or a tenth of its size
      const mLat = Math.max((n - s) * 0.1, 1 / KM);
      const mLon = Math.max((e - w) * 0.1, 1 / (KM * Math.cos((((s + n) / 2) * Math.PI) / 180)));
      const b: AtlasBox = [Math.max(-180, w - mLon), Math.max(-85, s - mLat), Math.min(180, e + mLon), Math.min(85, n + mLat)].map((v) => Math.round(v * 1e5) / 1e5) as AtlasBox;
      chooseBox(b);
      handle.current?.show(b);
    });
  }, [routeId]);

  // ---------- the area ----------

  function chooseBox(b: AtlasBox | null) {
    setBox(b);
    setConfirming(false);
    setStartError("");
  }

  // a suggested name, until the user writes their own
  useEffect(() => {
    if (nameTouched || !box || !places) return;
    setName(suggestName(places, box));
  }, [box, places, nameTouched]);

  // local maps the area fits in (can be cut with no connection)
  const localFits = useMemo(() => {
    if (!box || !status) return [];
    const zoom = status.details[detail].maxzoom;
    return status.local.filter((l) => l.bounds && contains(l.bounds, box) && l.maxzoom >= zoom);
  }, [box, status, detail]);

  const remote = status?.sources[0] ?? null;
  const online = connection?.ok ?? false;
  // the source: what the user chose, else online when it works, else a map here that covers the area
  const sourceId = useMemo(() => {
    if (sourceChoice && (sourceChoice === remote?.id || localFits.some((l) => l.id === sourceChoice))) return sourceChoice;
    if (online && remote) return remote.id;
    return localFits[0]?.id ?? remote?.id ?? null;
  }, [sourceChoice, remote, localFits, online]);
  const local = localFits.find((l) => l.id === sourceId) ?? null;

  // the limits are known here: say "too large" at once, without asking
  const limitError = useMemo(() => {
    if (!box || !status) return "";
    const s = sizeOf(box);
    if (s.width < 0.2 || s.height < 0.2) return "the area is too small. make it at least 200 m across";
    const max = status.details[detail].maxAreaKm2;
    const area = s.width * s.height;
    if (area > max) return `the area is too large for ${detail} detail: about ${Math.round(area).toLocaleString("en")} km², the limit is ${max.toLocaleString("en")} km². make it smaller${detail === "detailed" ? " or choose standard detail" : ""}`;
    return "";
  }, [box, status, detail]);

  // the real size, worked out by the map maker from the source (a moment after the area stops changing)
  const busy = job ? ["preparing", "downloading", "verifying", "saving"].includes(job.state) : false;
  const areaKey = box && !limitError && !drawing ? JSON.stringify([box, detail]) : "";

  // first: is it already here? answered from this computer, with or without a connection
  useEffect(() => {
    if (!areaKey || !box || busy) return;
    let live = true;
    const timer = setTimeout(async () => {
      const map = await atlas.existing({ bbox: box, detail, packId: pack?.id ?? null }).catch(() => null);
      if (live) setExisting({ key: areaKey, map });
    }, 120);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [areaKey, busy, status, pack]);
  const checked = existing !== null && existing.key === areaKey;
  const saved = checked && !busy ? existing.map : null;

  // only a new area needs a size
  const estimateKey = areaKey && sourceId && checked && !saved ? JSON.stringify([box, detail, sourceId]) : "";
  const sequence = useRef(0);
  useEffect(() => {
    if (!estimateKey || !box || !sourceId || busy) {
      setEstimate({ state: "idle" });
      return;
    }
    if (!local && !online) {
      setEstimate({ state: "idle" });
      return;
    }
    const mine = ++sequence.current;
    setEstimate({ state: "loading" });
    const timer = setTimeout(async () => {
      const result = await atlas.estimate({ bbox: box, detail, sourceId }).catch(() => ({ ok: false as const, error: "the size couldn't be worked out" }));
      if (mine !== sequence.current || ("superseded" in result && result.superseded)) return;
      setEstimate({ state: "done", result });
      if (!result.ok && "connection" in result && result.connection) atlas.connection().then(setConnection).catch(() => {});
    }, 650);
    return () => clearTimeout(timer);
  }, [estimateKey, online, busy]);

  const est = estimate.state === "done" && estimate.result.ok ? estimate.result : null;
  const estError = estimate.state === "done" && !estimate.result.ok ? estimate.result.error ?? "" : est?.error ?? "";
  const canSave = Boolean(box && est && !est.tooLarge && !limitError && !busy);

  async function save() {
    if (!box || !sourceId || !est) return;
    setStartError("");
    const result = await atlas.start({ bbox: box, detail, sourceId, name: name.trim() || "Atlas map", packId: pack && forPack ? pack.id : null, estimate: est.bytes });
    setConfirming(false);
    if (!result.ok) {
      if (result.existing) setExisting({ key: areaKey, map: result.existing });
      else setStartError(result.error);
    }
  }

  /** puts the map that's already here into the trip pack: the same file, not a copy */
  async function reuse(map: AtlasExisting) {
    if (!pack) return;
    setAdding(true);
    setStartError("");
    const error = await addToPack(pack.id, map.id);
    setAdding(false);
    if (error) setStartError(error);
  }

  function pickPlace(p: Place) {
    const b: AtlasBox = [p[3], p[4], p[5], p[6]];
    setQuery("");
    handle.current?.show(b);
    // a town or a peak is a sensible first area; a whole mountain range or island group isn't
    if (status && areaKm2(b) <= status.details.standard.maxAreaKm2) {
      chooseBox(b);
      if (!nameTouched) setName(p[0]);
      setFocusHint("");
    } else {
      chooseBox(null);
      setFocusHint(`${p[0]} is larger than one map can be. select an area within it.`);
    }
  }

  function useVisible() {
    const b = handle.current?.visibleBox();
    if (b) chooseBox(b);
    setDrawing(false);
  }

  const results = places && query ? findPlaces(places, query) : [];
  const detailInfo = status?.details;
  const making = Boolean(job && job.state !== "failed" && job.state !== "cancelled");
  const sourceDate = connection?.dataDate || remote?.dataDate;
  // next to the save button: what it would save, or why it can't yet
  const saveHint = !box
    ? "choose an area first"
    : limitError
      ? "adjust the area"
      : est?.tooLarge
        ? "too large to save"
        : est
          ? `about ${formatSize(est.bytes)}`
          : !local && connection && !online
            ? "no connection"
            : estError
              ? "can't be saved"
              : "working out the size";

  if (!status) return <main className="flex-1 bg-[#ece8df]" />;

  return (
    <main className="relative flex-1 overflow-hidden bg-[#ece8df]" style={{ minHeight: "100vh" }}>
      <Suspense fallback={<p className={`absolute inset-0 flex items-center justify-center text-sm ${muted}`}>loading the map</p>}>
        <AtlasMap
          ref={handle}
          overview={status.overview}
          attribution={status.overviewInfo.attribution}
          box={busy && job ? job.bbox : box}
          drawing={drawing && !busy}
          route={route ? route.parts ?? [route.line] : null}
          details={status.local}
          onView={(v) => setView((old) => (JSON.stringify(old) === JSON.stringify(v) ? old : v))}
          onBox={(b) => !busy && chooseBox(b)}
          onDrawEnd={() => setDrawing(false)}
          onError={setMapError}
        />
      </Suspense>

      <aside
        className="absolute left-4 top-4 z-10 flex max-h-[calc(100%-4.5rem)] w-[360px] max-w-[calc(100%-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-700 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        aria-label="Fjord Atlas"
      >
        <div className="flex items-start justify-between gap-3 px-5 pb-1 pt-4">
          <div className="min-w-0">
            {pack && (
              <button type="button" onClick={() => go(`fjord://packs/${pack.id}`)} className={`mb-1 block max-w-full truncate rounded text-left text-xs text-slate-400 hover:text-(--accent) ${ring}`}>
                {pack.name}
              </button>
            )}
            <h1 className="font-serif text-2xl leading-tight text-slate-900 dark:text-slate-100">Fjord Atlas</h1>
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
            {status.extractorProblem && <p className={warn}>No new maps can be made: {status.extractorProblem}.</p>}
            {job && making ? (
              <JobView job={job} onDone={() => atlas.dismiss().then(() => chooseBox(null))} />
            ) : (
              <>
                {job && (
                  <div className="flex flex-col gap-1" role="status">
                    <p className={job.state === "failed" ? warn : muted}>
                      {job.state === "failed" ? job.error : job.error ? `cancelled: ${job.error}. nothing was saved.` : "cancelled. nothing was saved."}
                    </p>
                    <div className="flex gap-4">
                      {job.state === "failed" && box && est && (
                        <button type="button" onClick={() => atlas.dismiss().then(save)} className={textButton}>
                          try again
                        </button>
                      )}
                      <button type="button" onClick={() => atlas.dismiss()} className={quietButton}>
                        {job.state === "failed" ? "back" : "ok"}
                      </button>
                    </div>
                  </div>
                )}

                {!box && <p className={muted}>Find a place or select an area on the map, and Atlas saves it as an offline map.</p>}

                {/* a place */}
                <section className="flex flex-col gap-2" aria-label="find a place">
                  <div className="relative">
                    <Search size={14} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
                    <input
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && results[0] && pickPlace(results[0])}
                      placeholder="find a place"
                      aria-label="find a place"
                      className={`${field} pl-9`}
                    />
                  </div>
                  {query.trim().length >= 2 && (
                    <div className="flex flex-col" role="list" aria-label="places">
                      {results.map((p, i) => (
                        <button key={`${p[0]}-${i}`} type="button" role="listitem" onClick={() => pickPlace(p)} className={`flex items-baseline justify-between gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 ${ring}`}>
                          <span className="min-w-0 truncate text-slate-700 dark:text-slate-200">{p[0]}</span>
                          <span className={`shrink-0 truncate ${faint}`}>{[p[1] === "town" ? "" : p[1], p[2]].filter(Boolean).join(", ")}</span>
                        </button>
                      ))}
                      {places && results.length === 0 && <p className={`px-2 ${muted}`}>no place found</p>}
                      <p className={`px-2 pt-1 ${faint}`}>towns, regions and peaks from Natural Earth, searched on this computer</p>
                    </div>
                  )}
                  {focusHint && <p className={muted}>{focusHint}</p>}
                </section>

                {/* the area */}
                <section className="flex flex-col gap-2" aria-label="area">
                  <h2 className={heading}>area</h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => setDrawing((d) => !d)} aria-pressed={drawing} className={drawing ? `${secondary} border-(--accent) text-(--accent)` : secondary}>
                      <SquareDashed size={14} aria-hidden /> {drawing ? "drag on the map" : "select area"}
                    </button>
                    <button type="button" onClick={useVisible} className={quietButton}>
                      use the visible area
                    </button>
                  </div>
                  {routes.length > 0 && (
                    <select value={routeId} onChange={(e) => setRouteId(e.target.value)} aria-label="fit the area to a route" className={field}>
                      <option value="">fit to a route…</option>
                      {routes.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.title}
                        </option>
                      ))}
                    </select>
                  )}
                  {box ? (
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="text-slate-700 dark:text-slate-200">{sizeText(box)}</p>
                      <button type="button" onClick={() => chooseBox(null)} className={quietButton}>
                        clear
                      </button>
                    </div>
                  ) : (
                    drawing && <p className={muted}>press and drag on the map to draw the area. afterwards, drag its corners to adjust it.</p>
                  )}
                  {limitError && <p className={warn}>{limitError}</p>}
                </section>

                {/* detail */}
                {box && detailInfo && (
                  <fieldset className="flex flex-col gap-2">
                    <legend className={`${heading} mb-2`}>detail</legend>
                    <DetailOption value="standard" current={detail} onChange={setDetail} title="Standard" text={`streets, paths, buildings and places. zoom levels up to ${detailInfo.standard.maxzoom}`} />
                    <DetailOption value="detailed" current={detail} onChange={setDetail} title="Detailed" text={`adds house numbers and the smallest details. up to ${detailInfo.detailed.maxzoom}, usually about twice the size`} />
                  </fieldset>
                )}

                {/* name */}
                {box && (
                  <label className="flex flex-col gap-2">
                    <span className={heading}>name</span>
                    <input
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        setNameTouched(true);
                      }}
                      maxLength={80}
                      placeholder="name of the map"
                      className={field}
                    />
                  </label>
                )}

                {/* where it comes from, how big it is */}
                {box && !limitError && !saved && (
                  <section className="flex flex-col gap-1.5" aria-label="size" aria-live="polite">
                    <h2 className={heading}>size</h2>
                    {localFits.length > 0 && remote && (
                      <select value={sourceId ?? ""} onChange={(e) => setSourceChoice(e.target.value)} aria-label="where the map comes from" className={`${field} mb-1`}>
                        <option value={remote.id}>online: OpenStreetMap data via Protomaps</option>
                        {localFits.map((l) => (
                          <option key={l.id} value={l.id}>
                            cut from {l.title}, on this computer
                          </option>
                        ))}
                      </select>
                    )}
                    {estimate.state === "loading" && (
                      <p className={`flex items-center gap-1.5 ${muted}`}>
                        <Loader2 size={13} className="animate-spin" aria-hidden /> working out the size
                      </p>
                    )}
                    {est && !est.tooLarge && (
                      <>
                        <p className="text-slate-800 dark:text-slate-100">estimated {formatSize(est.bytes)}</p>
                        <p className={muted}>{est.local ? "no download needed" : `downloads about ${formatSize(est.download)}`}</p>
                      </>
                    )}
                    {estError && estError !== status.extractorProblem && <p className={warn}>{estError}</p>}
                    {!local && !online && connection && (
                      <p className={`flex items-start gap-1.5 ${warn}`}>
                        <WifiOff size={14} className="mt-0.5 shrink-0" aria-hidden /> {connection.error || "you're offline. Atlas needs a connection to make a map from the online source"}
                      </p>
                    )}
                    <p className={faint}>
                      {local ? `from ${local.title}${local.dataDate ? `, data from ${dateText(local.dataDate)}` : ""}` : remote ? `OpenStreetMap data via Protomaps, from ${dateText(sourceDate)}` : ""}
                    </p>
                  </section>
                )}

              </>
            )}
            {mapError && <p className={faint}>part of the map preview couldn't be drawn</p>}
          </div>
        )}

        {/* the main action: always in view, however small the window or long the panel */}
        {!making && (
          <section className="flex shrink-0 flex-col gap-3 border-t border-slate-100 px-5 py-4 text-sm dark:border-slate-800" aria-label={saved ? "saved map" : "save"}>
            {saved ? (
              <SavedMap map={saved} pack={pack} adding={adding} onAdd={() => reuse(saved)} />
            ) : confirming && est ? (
              <>
                <p>
                  Save {name.trim() || "this map"} offline? It's about {formatSize(est.bytes)}
                  {est.local ? "." : `, and downloads about ${formatSize(est.download)} from ${remote?.provider || "the map source"}.`}
                </p>
                <div className="flex items-center gap-4">
                  <button type="button" onClick={save} className={primary} autoFocus>
                    Save
                  </button>
                  <button type="button" onClick={() => setConfirming(false)} className={quietButton}>
                    back
                  </button>
                </div>
              </>
            ) : (
              <>
                {pack && box && (
                  <label className="flex min-w-0 items-center gap-2 text-slate-600 dark:text-slate-300">
                    <input type="checkbox" checked={forPack} onChange={(e) => setForPack(e.target.checked)} className="shrink-0 accent-(--accent)" />
                    <span className="truncate">add it to {pack.name}</span>
                  </label>
                )}
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => setConfirming(true)} disabled={!canSave} className={`${primary} shrink-0`}>
                    Save area offline
                  </button>
                  <span className={`min-w-0 text-xs ${muted}`} aria-live="polite">
                    {saveHint}
                  </span>
                </div>
              </>
            )}
            {startError && <p className={warn}>{startError}</p>}
          </section>
        )}
      </aside>

      {/* the overview has no streets or paths: say so where that starts to matter */}
      {status.overview && view.kind !== "overview" && !making && (
        <p className="pointer-events-none absolute right-4 top-4 z-10 max-w-[min(24rem,calc(100%-25rem))] rounded-2xl bg-white/85 px-3.5 py-1.5 text-xs text-slate-600" role="status">
          {view.kind === "rough" ? "rough overview. the saved map has streets and paths" : `drawn from ${view.title}`}
        </p>
      )}

      <div className="absolute bottom-10 right-4 z-10 flex flex-col gap-2">
        <button type="button" onClick={() => handle.current?.zoomIn()} aria-label="zoom in" title="zoom in" className={control}>
          <Plus size={17} />
        </button>
        <button type="button" onClick={() => handle.current?.zoomOut()} aria-label="zoom out" title="zoom out" className={control}>
          <Minus size={17} />
        </button>
      </div>

      {/* what this map is, and its credits (openstreetmap's odbl asks for them) */}
      <p className="absolute bottom-2 right-4 z-10 max-w-[calc(100%-2rem)] truncate rounded-full bg-white/85 px-3 py-0.5 text-[11px] text-slate-600">
        {status.overview ? "overview map · " : ""}
        <a href="https://www.openstreetmap.org/copyright" className="hover:underline">
          © OpenStreetMap contributors
        </a>
        {" · "}
        <a href="https://protomaps.com" className="hover:underline">
          protomaps
        </a>
        {" · "}
        <a href="https://www.naturalearthdata.com" className="hover:underline">
          natural earth
        </a>
      </p>
    </main>
  );
}

/** adds a library map to a trip pack and checks that it's really in it; returns what went wrong, or "" */
async function addToPack(packId: string, itemId: string) {
  const pack = await window.electron?.packs?.addItems?.(packId, [itemId]).catch(() => null);
  if (!pack) return "the trip pack no longer exists";
  return pack.items.includes(itemId) ? "" : "the map is no longer in the library";
}

/** the chosen area is already on this computer: use that map instead of making it again */
function SavedMap({ map, pack, adding, onAdd }: { map: AtlasExisting; pack: TripPack | null; adding: boolean; onAdd: () => void }) {
  const inPack = pack?.items.includes(map.id) ?? false;
  const open = () => go(`fjord://maps?item=${map.id}${inPack && pack ? `&pack=${pack.id}` : ""}`);
  return (
    <>
      <div className="flex flex-col gap-0.5" role="status">
        <p className="[overflow-wrap:anywhere]">{inPack ? `${map.title} is in ${pack!.name}` : `already saved as ${map.title}`}</p>
        <p className={faint}>{[formatSize(map.size), map.dataDate && `data from ${dateText(map.dataDate)}`].filter(Boolean).join(", ")}</p>
      </div>
      {!pack ? (
        <>
          <button type="button" onClick={open} className={`${primary} self-start`}>
            Open map
          </button>
          <PackPicker key={map.id} itemId={map.id} title={map.title} />
        </>
      ) : inPack ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" onClick={() => go(`fjord://packs/${pack.id}`)} className={`${primary} max-w-full truncate`}>
            Open {pack.name}
          </button>
          <button type="button" onClick={open} className={textButton}>
            open map
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" onClick={onAdd} disabled={adding} className={`${primary} max-w-full truncate`}>
            Add to {pack.name}
          </button>
          <button type="button" onClick={open} className={textButton}>
            open map
          </button>
        </div>
      )}
    </>
  );
}

/** puts a library map into a trip pack chosen here, or a new one */
function PackPicker({ itemId, title, onAdded }: { itemId: string; title: string; onAdded?: (pack: { id: string; name: string }) => void }) {
  const [packs, setPacks] = useState<TripPack[]>([]);
  const [choice, setChoice] = useState("");
  const [newName, setNewName] = useState("");
  const [error, setError] = useState("");
  const [added, setAdded] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    window.electron?.packs?.list?.().then((list) => setPacks(list ?? []));
  }, []);

  async function add() {
    setError("");
    let pack = packs.find((p) => p.id === choice) ?? null;
    if (choice === "new") pack = (await window.electron?.packs?.create?.({ name: newName.trim() || title })) ?? null;
    if (!pack) return setError(choice === "new" ? "the pack couldn't be made" : "the trip pack no longer exists");
    const problem = await addToPack(pack.id, itemId);
    if (problem) return setError(problem);
    setAdded({ id: pack.id, name: pack.name });
    onAdded?.({ id: pack.id, name: pack.name });
  }

  if (added) {
    return (
      <button type="button" onClick={() => go(`fjord://packs/${added.id}`)} className={`${textButton} max-w-full self-start truncate`}>
        added to {added.name}
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <select value={choice} onChange={(e) => setChoice(e.target.value)} aria-label="add to a trip pack" className={`${field} min-w-0 flex-1`}>
          <option value="">add to a trip pack…</option>
          {packs.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
          <option value="new">new trip pack…</option>
        </select>
        <button type="button" onClick={add} disabled={!choice} className={`${textButton} shrink-0`}>
          add
        </button>
      </div>
      {choice === "new" && <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={title} aria-label="name of the new trip pack" maxLength={80} className={field} />}
      {error && <p className={warn}>{error}</p>}
    </div>
  );
}

function DetailOption({ value, current, onChange, title, text }: { value: AtlasDetail; current: AtlasDetail; onChange: (d: AtlasDetail) => void; title: string; text: string }) {
  const on = value === current;
  return (
    <label className={`flex cursor-pointer gap-3 rounded-xl border px-3.5 py-2.5 transition-colors duration-150 ${on ? "border-(--accent)" : "border-slate-200 hover:border-slate-300 dark:border-slate-700"}`}>
      <input type="radio" name="detail" value={value} checked={on} onChange={() => onChange(value)} className="mt-1 accent-(--accent)" />
      <span className="flex flex-col gap-0.5">
        <span className="text-slate-800 dark:text-slate-100">{title}</span>
        <span className={muted}>{text}</span>
      </span>
    </label>
  );
}

const STEPS: Record<string, string> = { preparing: "preparing", downloading: "downloading the map data", verifying: "checking the map", saving: "saving to the offline library" };

function JobView({ job, onDone }: { job: AtlasJob; onDone: () => void }) {
  const atlas = window.electron!.atlas!;
  const [addedHere, setAdded] = useState<{ id: string; name: string } | null>(null);
  // added to a pack: the one it was made for, or one chosen here
  const added = addedHere ?? job.result?.packAdded ?? null;

  if (job.state !== "saved" || !job.result) {
    return (
      <section className="flex flex-col gap-3" aria-live="polite" aria-label="making the map">
        <p className="font-serif text-lg text-slate-900 dark:text-slate-100">{job.name}</p>
        <p className={`flex items-center gap-1.5 ${muted}`}>
          <Loader2 size={13} className="animate-spin" aria-hidden />
          {STEPS[job.state] ?? job.state}
          {job.state === "downloading" && job.percent !== null ? `, ${job.percent}%` : ""}
        </p>
        {job.state === "downloading" && job.percent !== null && (
          <div className="h-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={job.percent} aria-label="download">
            <div className="h-full bg-(--accent)" style={{ width: `${job.percent}%` }} />
          </div>
        )}
        {job.estimate && <p className={faint}>estimated {formatSize(job.estimate)}</p>}
        {job.state !== "saving" && (
          <button type="button" onClick={() => atlas.cancel()} className={`${quietButton} self-start`}>
            cancel
          </button>
        )}
      </section>
    );
  }

  const r = job.result;
  return (
    <section className="flex flex-col gap-4" aria-live="polite" aria-label="map saved">
      <div className="flex flex-col gap-1">
        <p className={heading}>saved offline</p>
        <p className="font-serif text-xl text-slate-900 [overflow-wrap:anywhere] dark:text-slate-100">{r.title}</p>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className={muted}>size</dt>
        <dd>{formatSize(r.size)}</dd>
        <dt className={muted}>data from</dt>
        <dd>{dateText(r.dataDate) || "unknown"}</dd>
        <dt className={muted}>area</dt>
        <dd>{boundsText(r.bbox)}</dd>
        <dt className={muted}>zoom levels</dt>
        <dd>
          {r.minzoom} to {r.maxzoom}
        </dd>
        <dt className={muted}>source</dt>
        <dd>{r.sourceName}</dd>
      </dl>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => go(`fjord://maps?item=${r.itemId}${added ? `&pack=${added.id}` : ""}`)} className={primary}>
          Open map
        </button>
        {added && (
          <button type="button" onClick={() => go(`fjord://packs/${added.id}`)} className={secondary}>
            Open {added.name}
          </button>
        )}
      </div>
      {r.packError && <p className={warn}>{r.packError}</p>}
      {added ? (
        <p className={muted}>added to {added.name}. it's also in the offline library.</p>
      ) : (
        <div className="flex flex-col gap-2">
          <p className={muted}>it's in the offline library.</p>
          <PackPicker itemId={r.itemId} title={r.title} onAdded={setAdded} />
        </div>
      )}
      <button type="button" onClick={onDone} className={`${quietButton} self-start`}>
        make another map
      </button>
    </section>
  );
}
