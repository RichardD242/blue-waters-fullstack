import { useEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";

interface MapViewProps {
  /** library id of an mbtiles map, or null to draw only the route */
  mapId: string | null;
  minZoom?: number;
  maxZoom?: number;
  /** [west, south, east, north] */
  bounds: [number, number, number, number];
  line?: [number, number][]; // [lat, lon]
  attribution?: string;
}

const TILE = 256;
const worldX = (lon: number, z: number) => ((lon + 180) / 360) * TILE * 2 ** z;
const worldY = (lat: number, z: number) => {
  const rad = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * TILE * 2 ** z;
};

// a small, fully local map: tiles come from the user's own mbtiles file over fjord://, the route is svg
export default function MapView({ mapId, minZoom = 0, maxZoom = 18, bounds, line = [], attribution }: MapViewProps) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 480 });
  const [zoom, setZoom] = useState<number | null>(null);
  const [center, setCenter] = useState<[number, number]>([(bounds[1] + bounds[3]) / 2, (bounds[0] + bounds[2]) / 2]);
  const drag = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);

  useEffect(() => {
    const node = box.current;
    if (!node) return;
    const observer = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // first zoom: the whole area fits
  useEffect(() => {
    if (zoom !== null) return;
    let z = maxZoom;
    while (z > minZoom && (worldX(bounds[2], z) - worldX(bounds[0], z) > size.w * 0.85 || worldY(bounds[1], z) - worldY(bounds[3], z) > size.h * 0.85)) z--;
    setZoom(Math.max(minZoom, Math.min(maxZoom, z)));
  }, [size, bounds, minZoom, maxZoom, zoom]);

  const z = zoom ?? minZoom;
  const cx = worldX(center[1], z);
  const cy = worldY(center[0], z);
  const left = cx - size.w / 2;
  const top = cy - size.h / 2;

  const tiles = useMemo(() => {
    if (!mapId) return [];
    const list = [];
    const max = 2 ** z;
    for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + size.w) / TILE); tx++) {
      for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + size.h) / TILE); ty++) {
        if (ty < 0 || ty >= max) continue;
        list.push({ tx, ty, x: ((tx % max) + max) % max });
      }
    }
    return list;
  }, [mapId, z, left, top, size]);

  const points = line.map(([lat, lon]) => `${(worldX(lon, z) - left).toFixed(1)},${(worldY(lat, z) - top).toFixed(1)}`).join(" ");

  function move(dx: number, dy: number, from = { cx, cy }) {
    const nx = from.cx - dx;
    const ny = from.cy - dy;
    const lon = (nx / (TILE * 2 ** z)) * 360 - 180;
    const n = Math.PI - (2 * Math.PI * ny) / (TILE * 2 ** z);
    const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
    setCenter([Math.max(-85, Math.min(85, lat)), lon]);
  }

  const zoomBtn =
    "flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:text-(--accent) disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300";

  return (
    <div className="relative w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
      <div
        ref={box}
        className="relative h-[28rem] cursor-grab select-none active:cursor-grabbing"
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, cx, cy };
        }}
        onPointerMove={(e) => drag.current && move(e.clientX - drag.current.x, e.clientY - drag.current.y, drag.current)}
        onPointerUp={() => (drag.current = null)}
        aria-label="map"
        role="img"
      >
        {tiles.map((t) => (
          <img
            key={`${z}-${t.tx}-${t.ty}`}
            src={`fjord://offline/tiles/${mapId}/${z}/${t.x}/${t.ty}`}
            alt=""
            draggable={false}
            onError={(e) => ((e.target as HTMLImageElement).style.visibility = "hidden")}
            className="absolute h-64 w-64 max-w-none"
            style={{ left: t.tx * TILE - left, top: t.ty * TILE - top }}
          />
        ))}
        {line.length > 1 && (
          <svg className="pointer-events-none absolute inset-0 h-full w-full">
            {/* dark outline, so the line shows on light and dark maps and in every palette */}
            <polyline points={points} fill="none" stroke="#0f172a" strokeWidth="7" strokeLinejoin="round" strokeLinecap="round" opacity="0.7" />
            <polyline points={points} fill="none" stroke="var(--accent)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
          </svg>
        )}
      </div>
      <div className="absolute right-3 top-3 flex flex-col gap-2">
        <button type="button" aria-label="zoom in" className={zoomBtn} disabled={z >= maxZoom} onClick={() => setZoom(Math.min(maxZoom, z + 1))}>
          <Plus size={16} />
        </button>
        <button type="button" aria-label="zoom out" className={zoomBtn} disabled={z <= minZoom} onClick={() => setZoom(Math.max(minZoom, z - 1))}>
          <Minus size={16} />
        </button>
      </div>
      {attribution && (
        <p className="absolute bottom-0 right-0 max-w-full truncate rounded-tl-lg bg-white/85 px-2 py-0.5 text-[11px] text-slate-500 dark:bg-slate-900/85 dark:text-slate-400">
          {attribution.replace(/<[^>]+>/g, "")}
        </p>
      )}
    </div>
  );
}
