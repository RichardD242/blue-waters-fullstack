import { useEffect, useRef, useState } from "react";
import { ArrowLeft, WifiOff } from "lucide-react";
import MapView from "../browser/components/MapView.tsx";
import type { LibraryItem, RouteData } from "../browser/types.ts";
import { go, useTitle } from "./usePage.ts";

type MapInfo = { bounds?: [number, number, number, number] | null; minzoom?: number; maxzoom?: number; attribution?: string; error?: string; tiles?: number };

const overlaps = (a: number[], b: number[]) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
const contains = (a: number[], b: number[]) => a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3];

// fjord://offline/<id>: notes, gpx routes and mbtiles maps (things chromium can't show by itself)
export default function OfflineItemPage({ id }: { id: string }) {
  const library = window.electron?.library;
  const [item, setItem] = useState<LibraryItem | null | undefined>(undefined);
  const [route, setRoute] = useState<RouteData | null>(null);
  const [maps, setMaps] = useState<LibraryItem[]>([]);
  const [mapId, setMapId] = useState<string | null>(null);
  const [saved, setSaved] = useState(true);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useTitle(item?.title ?? "offline library");

  useEffect(() => {
    library?.get(id).then((found) => {
      setItem(found);
      if (found?.kind === "route") library.route(id).then(setRoute);
    });
    library?.list().then((all) => setMaps(all.filter((i) => i.kind === "map" && i.available && (i.meta as MapInfo)?.bounds && !(i.meta as MapInfo).error)));
  }, [id, library]);

  // a route uses the first saved map that covers it
  useEffect(() => {
    if (!route?.bounds || mapId) return;
    // the map that covers the whole route first, otherwise one that covers part of it
    const fit = maps.find((m) => contains((m.meta as MapInfo).bounds!, route.bounds!)) ?? maps.find((m) => overlaps((m.meta as MapInfo).bounds!, route.bounds!));
    if (fit) setMapId(fit.id);
  }, [route, maps, mapId]);

  if (item === undefined) return null;
  if (item === null) {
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

  const map = maps.find((m) => m.id === mapId);
  const mapInfo = (item.kind === "map" ? item.meta : map?.meta) as MapInfo | undefined;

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

      {item.kind === "note" && (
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
      )}

      {item.kind === "route" && (
        <div className="flex w-full max-w-3xl flex-col gap-4">
          <h1 className="font-serif text-4xl text-slate-900 dark:text-slate-100">{item.title}</h1>
          {route ? (
            <>
              <p className="flex flex-wrap gap-x-4 text-sm text-slate-500 dark:text-slate-400">
                <span>{route.km} km</span>
                {route.ascent ? <span>{route.ascent.toLocaleString()} m climb</span> : null}
                <span>{route.points} points</span>
                {route.waypoints.length > 0 && <span>{route.waypoints.length === 1 ? "1 waypoint" : `${route.waypoints.length} waypoints`}</span>}
              </p>
              {route.description && <p className="text-slate-500 dark:text-slate-400">{route.description}</p>}
              {route.bounds ? (
                <MapView
                  key={mapId ?? "none"}
                  mapId={mapId}
                  minZoom={map ? (mapInfo?.minzoom ?? 0) : 3}
                  maxZoom={map ? (mapInfo?.maxzoom ?? 16) : 17}
                  bounds={route.bounds}
                  line={route.line}
                  attribution={map ? mapInfo?.attribution : undefined}
                />
              ) : (
                <p className="text-sm text-slate-400">this route has no points to draw</p>
              )}
              {maps.length > 0 ? (
                <label className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                  map
                  <select
                    value={mapId ?? ""}
                    onChange={(e) => setMapId(e.target.value || null)}
                    className="rounded-full border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">no map, route only</option>
                    {maps.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <p className="text-sm text-slate-400 dark:text-slate-500">
                  there's no map for this area on this computer, so only the route line is shown. add an mbtiles map file to the library to see it on a map.
                </p>
              )}
              {map && route.bounds && !contains((mapInfo?.bounds ?? [0, 0, 0, 0]) as number[], route.bounds) && (
                <p className="text-sm text-amber-600 dark:text-amber-400">
                  {overlaps((mapInfo?.bounds ?? [0, 0, 0, 0]) as number[], route.bounds) ? "this map covers only part of the route" : "this map doesn't cover the route"}
                </p>
              )}
              {route.waypoints.length > 0 && <p className="text-sm text-slate-500 dark:text-slate-400">waypoints: {route.waypoints.join(", ")}</p>}
              <p className="text-xs text-slate-400 dark:text-slate-500">for planning and reference only, not for navigation in an emergency.</p>
            </>
          ) : (
            <p className="text-sm text-slate-400">reading the route</p>
          )}
        </div>
      )}

      {item.kind === "map" && (
        <div className="flex w-full max-w-3xl flex-col gap-4">
          <h1 className="font-serif text-4xl text-slate-900 dark:text-slate-100">{item.title}</h1>
          {mapInfo?.bounds && !mapInfo.error ? (
            <>
              <p className="flex flex-wrap gap-x-4 text-sm text-slate-500 dark:text-slate-400">
                <span>
                  zoom {mapInfo.minzoom} to {mapInfo.maxzoom}
                </span>
                <span>
                  area {mapInfo.bounds[1].toFixed(3)}, {mapInfo.bounds[0].toFixed(3)} to {mapInfo.bounds[3].toFixed(3)}, {mapInfo.bounds[2].toFixed(3)}
                </span>
                {mapInfo.tiles ? <span>{mapInfo.tiles.toLocaleString()} tiles</span> : null}
              </p>
              {!mapInfo.attribution && (
                <p className="text-sm text-slate-400 dark:text-slate-500">this map file names no source. check where it came from and credit it when you share it.</p>
              )}
              <MapView mapId={item.id} minZoom={mapInfo.minzoom ?? 0} maxZoom={mapInfo.maxzoom ?? 16} bounds={mapInfo.bounds} attribution={mapInfo.attribution} />
            </>
          ) : (
            <p className="text-sm text-slate-400 dark:text-slate-500">{mapInfo?.error ?? "this map file has no area information, so it can't be shown"}</p>
          )}
        </div>
      )}
    </main>
  );
}
