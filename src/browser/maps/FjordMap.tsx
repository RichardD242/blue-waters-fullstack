// The interactive map: MapLibre GL JS drawing a local map file, with a route on top.
// - vector maps (protomaps .pmtiles) are read through window.electron.maps.read: a library map id
//   and a bounded byte range, nothing else. no network, no file paths in the page
// - picture maps (.mbtiles, .pmtiles with png/jpg/webp tiles) use the app's own tile addresses
// - stretches of the route without map coverage are drawn dashed
// Loaded only when a map is shown (React.lazy), and everything is released when it closes.
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, LngLatBoundsLike, Map as MapLibreMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { PMTiles, Protocol, type Source } from "pmtiles";
import { appBase, blankStyle, GAP_COLOR, rasterStyle, ROUTE_COLOR, vectorStyle } from "./style.ts";
import type { LibraryItem } from "../types.ts";

maplibregl.setWorkerUrl(new URL(workerUrl, window.location.href).href);
const protocol = new Protocol();
maplibregl.addProtocol("pmtiles", protocol.tile);

/** a map file read in ranges through the main process */
class BridgeSource implements Source {
  private readonly itemId: string;
  constructor(itemId: string) {
    this.itemId = itemId;
  }
  getKey() {
    return `fjord-map-${this.itemId}`;
  }
  async getBytes(offset: number, length: number) {
    const bytes: Uint8Array = await window.electron!.maps!.read(this.itemId, offset, length);
    return { data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer };
  }
}

type Meta = { format?: string; tileType?: string; bounds?: number[]; minzoom?: number; maxzoom?: number; attribution?: string; error?: string };

export interface FjordMapHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  fit: () => void;
}

interface FjordMapProps {
  map: LibraryItem | null;
  /** [lat, lon] parts of the route */
  route: [number, number][][] | null;
  /** stretches of the route that no map covers */
  gaps: [number, number][][];
  onReady?: () => void;
  onError?: (message: string) => void;
}

const lngLat = (parts: [number, number][][]) => parts.map((p) => p.map(([lat, lon]) => [lon, lat]));

function boundsOf(parts: [number, number][][]): [[number, number], [number, number]] | null {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const p of parts) for (const [lat, lon] of p) {
    w = Math.min(w, lon); e = Math.max(e, lon); s = Math.min(s, lat); n = Math.max(n, lat);
  }
  return Number.isFinite(w) ? [[w, s], [e, n]] : null;
}

function routeData(route: [number, number][][] | null, gaps: [number, number][][]) {
  return {
    type: "FeatureCollection" as const,
    features: [
      ...(route ? [{ type: "Feature" as const, properties: { kind: "route" }, geometry: { type: "MultiLineString" as const, coordinates: lngLat(route) } }] : []),
      ...(gaps.length ? [{ type: "Feature" as const, properties: { kind: "gap" }, geometry: { type: "MultiLineString" as const, coordinates: lngLat(gaps) } }] : []),
      ...(route?.[0]?.[0] ? [{ type: "Feature" as const, properties: { kind: "start" }, geometry: { type: "Point" as const, coordinates: [route[0][0][1], route[0][0][0]] } }] : []),
    ],
  };
}

const FjordMap = forwardRef<FjordMapHandle, FjordMapProps>(function FjordMap({ map, route, gaps, onReady, onError }, ref) {
  const container = useRef<HTMLDivElement>(null);
  const instance = useRef<MapLibreMap | null>(null);
  const latest = useRef({ route, gaps, map });
  latest.current = { route, gaps, map };

  const fit = (animate = true) => {
    const m = instance.current;
    if (!m) return;
    const { route: r, map: item } = latest.current;
    const routeBounds = r ? boundsOf(r) : null;
    const meta = (item?.meta ?? {}) as Meta;
    const target: LngLatBoundsLike | null = routeBounds ?? (meta.bounds && !meta.error ? [[meta.bounds[0], meta.bounds[1]], [meta.bounds[2], meta.bounds[3]]] : null);
    if (!target) return;
    // leave room for the panel on the left when the window is wide enough to have it beside the map
    const width = container.current?.clientWidth ?? 800;
    const height = container.current?.clientHeight ?? 600;
    const left = width > 900 ? 380 : 40;
    const padding = { top: Math.min(60, height * 0.1), bottom: Math.min(60, height * 0.1), left: Math.min(left, width * 0.4), right: Math.min(70, width * 0.1) };
    m.fitBounds(target, { padding, maxZoom: 15.5, duration: animate ? 600 : 0 });
  };

  useImperativeHandle(ref, () => ({
    zoomIn: () => instance.current?.zoomIn({ duration: 250 }),
    zoomOut: () => instance.current?.zoomOut({ duration: 250 }),
    fit,
  }));

  // one maplibre map per map file; switching files rebuilds it
  const mapKey = map ? `${map.id}:${map.size}:${map.updatedAt ?? map.savedAt}` : "none";
  useEffect(() => {
    const node = container.current;
    if (!node) return;
    const meta = (map?.meta ?? {}) as Meta;
    let style;
    let pmKey: string | null = null;
    if (map && !meta.error && meta.format === "pmtiles" && meta.tileType === "mvt") {
      const source = new BridgeSource(map.id);
      pmKey = source.getKey();
      protocol.add(new PMTiles(source));
      style = vectorStyle(`pmtiles://${pmKey}`, meta.attribution ?? "");
    } else if (map && !meta.error && meta.format === "pmtiles") {
      const source = new BridgeSource(map.id);
      pmKey = source.getKey();
      protocol.add(new PMTiles(source));
      style = rasterStyle(`pmtiles://${pmKey}/{z}/{x}/{y}`, meta.bounds ?? [-180, -85, 180, 85], meta.minzoom ?? 0, meta.maxzoom ?? 14, meta.attribution ?? "");
    } else if (map && !meta.error) {
      style = rasterStyle(`${appBase()}/offline/tiles/${map.id}/{z}/{x}/{y}`, meta.bounds ?? [-180, -85, 180, 85], meta.minzoom ?? 0, meta.maxzoom ?? 14, meta.attribution ?? "");
    } else {
      style = blankStyle();
    }

    const b = meta.bounds && !meta.error ? meta.bounds : null;
    // you can look around the region, but not wander far into blank paper
    const pad = b ? Math.max(b[2] - b[0], b[3] - b[1]) * 0.6 : 0;
    const m = new maplibregl.Map({
      container: node,
      style,
      bounds: b ? [[b[0], b[1]], [b[2], b[3]]] : undefined,
      maxBounds: b ? [[b[0] - pad, b[1] - pad], [b[2] + pad, b[3] + pad]] : undefined,
      minZoom: b ? Math.max(0, (meta.minzoom ?? 0) - 1) : 0,
      maxZoom: 18,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      fadeDuration: 150,
    });
    m.touchZoomRotate.disableRotation();
    m.keyboard.enable();
    // a scale only means something on a real map
    if (b) m.addControl(new maplibregl.ScaleControl({ unit: "metric", maxWidth: 110 }), "bottom-left");
    instance.current = m;

    m.on("load", () => {
      m.addSource("route", { type: "geojson", data: routeData(latest.current.route, latest.current.gaps) });
      m.addLayer({ id: "route-casing", type: "line", source: "route", filter: ["==", ["get", "kind"], "route"], layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": "#ffffff", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 4, 16, 8], "line-opacity": 0.9 } });
      m.addLayer({ id: "route-line", type: "line", source: "route", filter: ["==", ["get", "kind"], "route"], layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": ROUTE_COLOR, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 2, 16, 4.5] } });
      m.addLayer({ id: "route-gap", type: "line", source: "route", filter: ["==", ["get", "kind"], "gap"], layout: { "line-join": "round" }, paint: { "line-color": GAP_COLOR, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 2.5, 16, 5], "line-dasharray": [1, 1.4] } });
      m.addLayer({ id: "route-start", type: "circle", source: "route", filter: ["==", ["get", "kind"], "start"], paint: { "circle-radius": 5, "circle-color": "#ffffff", "circle-stroke-color": ROUTE_COLOR, "circle-stroke-width": 2.5 } });
      if (latest.current.route) fit(false);
      onReady?.();
    });
    m.on("error", (event: { error?: { message?: string } }) => {
      const message = String(event?.error?.message ?? "");
      // a missing tile is normal at the edge of a region; only say something about real failures
      if (!/404|not found|AbortError/i.test(message)) onError?.(message);
    });

    const observer = new ResizeObserver(() => m.resize());
    observer.observe(node);
    return () => {
      observer.disconnect();
      m.remove();
      instance.current = null;
      if (pmKey) protocol.tiles.delete(pmKey);
    };
  }, [mapKey]);

  // a different route (or new coverage) on the same map: update the line, then fit
  const routeKey = JSON.stringify([route?.[0]?.[0], route?.length, route?.reduce((n, p) => n + p.length, 0), gaps.length]);
  useEffect(() => {
    const m = instance.current;
    const source = m?.getSource("route") as GeoJSONSource | undefined;
    if (!m || !source) return;
    source.setData(routeData(route, gaps));
    if (route) fit();
  }, [routeKey]);

  // maplibre makes its container position: relative, so it gets a wrapper that fills the page
  return (
    <div className="absolute inset-0">
      <div ref={container} className="h-full w-full" aria-label="map" role="region" />
    </div>
  );
});

export default FjordMap;
