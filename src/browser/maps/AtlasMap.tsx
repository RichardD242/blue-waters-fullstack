// Fjord Atlas's map: the small bundled world overview, an area being chosen, and (optionally) a route.
// - the overview is read through window.electron.atlas.overview: bounded byte ranges of one bundled
//   file, nothing else. it only shows the world roughly; the detail comes with the map that's saved
// - where a detailed map is already in the library, it's drawn over the overview from that file, so
//   those places can be seen properly while choosing. still nothing from the internet
// - "select area" mode: drag a rectangle. afterwards each corner is a handle you can drag, or focus
//   and move with the arrow keys (shift for bigger steps)
// - one world, no copies: areas can't cross the 180° line
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, Map as MapLibreMap, MapMouseEvent } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { PMTiles, Protocol, type Source } from "pmtiles";
import { LibrarySource } from "./librarySource.ts";
import { blankStyle, detailLayers, ROUTE_COLOR, vectorStyle } from "./style.ts";
import type { AtlasBox } from "../../electron.d.ts";

maplibregl.setWorkerUrl(new URL(workerUrl, window.location.href).href);
const protocol = new Protocol();
maplibregl.addProtocol("pmtiles", protocol.tile);

const OVERVIEW_KEY = "fjord-atlas-overview";
const MAX_LAT = 85.05;
// library maps are drawn from here on (the overview is as good before), a few at a time
const DETAIL_ZOOM = 6;
const MAX_DETAIL_MAPS = 3;
// from here on the overview alone is too rough to tell streets and paths
const ROUGH_ZOOM = 8;

class OverviewSource implements Source {
  getKey() {
    return OVERVIEW_KEY;
  }
  async getBytes(offset: number, length: number) {
    const bytes: Uint8Array = await window.electron!.atlas!.overview(offset, length);
    return { data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer };
  }
}

/** a detailed map in the library that can be drawn here */
export interface DetailMap {
  itemId: string;
  title: string;
  bounds: AtlasBox;
}

/** what the middle of the map shows: only the overview, too close for it ("rough"), or a library map */
export type AtlasView = { kind: "overview" } | { kind: "rough" } | { kind: "detail"; title: string };

export interface AtlasMapHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  /** show an area, leaving room for the panel */
  show: (box: AtlasBox, animate?: boolean) => void;
  /** the middle part of what's visible, as an area (for "use the visible area") */
  visibleBox: () => AtlasBox | null;
}

interface AtlasMapProps {
  overview: boolean;
  attribution: string;
  box: AtlasBox | null;
  drawing: boolean;
  /** [lat, lon] parts of a route to show */
  route: [number, number][][] | null;
  details: DetailMap[];
  onView: (view: AtlasView) => void;
  onBox: (box: AtlasBox) => void;
  onDrawEnd: () => void;
  onError?: (message: string) => void;
}

const clampLon = (v: number) => Math.max(-180, Math.min(180, v));
const clampLat = (v: number) => Math.max(-MAX_LAT, Math.min(MAX_LAT, v));
const round = (v: number) => Math.round(v * 1e5) / 1e5;
const normal = (a: [number, number], b: [number, number]): AtlasBox => [
  round(clampLon(Math.min(a[0], b[0]))),
  round(clampLat(Math.min(a[1], b[1]))),
  round(clampLon(Math.max(a[0], b[0]))),
  round(clampLat(Math.max(a[1], b[1]))),
];

function boxData(box: AtlasBox | null) {
  if (!box) return { type: "FeatureCollection" as const, features: [] };
  const [w, s, e, n] = box;
  return {
    type: "FeatureCollection" as const,
    features: [{ type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } }],
  };
}

function routeData(route: [number, number][][] | null) {
  return {
    type: "FeatureCollection" as const,
    features: route ? [{ type: "Feature" as const, properties: {}, geometry: { type: "MultiLineString" as const, coordinates: route.map((p) => p.map(([lat, lon]) => [lon, lat])) } }] : [],
  };
}

/** the page's accent colour (set on the page's own wrapper), for the area outline */
function accent(node: HTMLElement) {
  const value = getComputedStyle(node).getPropertyValue("--accent").trim();
  return /^#[0-9a-f]{3,8}$/i.test(value) || /^rgb/i.test(value) ? value : "#2f6f62";
}

// corners: which of the box's numbers each one moves. [x index, y index]
const CORNERS: { id: string; label: string; x: 0 | 2; y: 1 | 3 }[] = [
  { id: "nw", label: "north-west corner", x: 0, y: 3 },
  { id: "ne", label: "north-east corner", x: 2, y: 3 },
  { id: "se", label: "south-east corner", x: 2, y: 1 },
  { id: "sw", label: "south-west corner", x: 0, y: 1 },
];

const AtlasMap = forwardRef<AtlasMapHandle, AtlasMapProps>(function AtlasMap({ overview, attribution, box, drawing, route, details, onView, onBox, onDrawEnd, onError }, ref) {
  const container = useRef<HTMLDivElement>(null);
  const instance = useRef<MapLibreMap | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const latest = useRef({ box, drawing, onBox, onDrawEnd, route, details, onView });
  latest.current = { box, drawing, onBox, onDrawEnd, route, details, onView };
  const drawn = useRef(new Map<string, string[]>()); // library map id -> its layers on the map now

  const padding = () => {
    const width = container.current?.clientWidth ?? 800;
    const height = container.current?.clientHeight ?? 600;
    // the panel is 360 wide and always beside the map: also in the smallest window (760)
    const left = width > 700 ? 400 : 40;
    return { top: Math.min(70, height * 0.12), bottom: Math.min(70, height * 0.12), left, right: Math.min(80, width * 0.1) };
  };

  useImperativeHandle(ref, () => ({
    zoomIn: () => instance.current?.zoomIn({ duration: 250 }),
    zoomOut: () => instance.current?.zoomOut({ duration: 250 }),
    show: (b, animate = true) => instance.current?.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: padding(), maxZoom: 13, duration: animate ? 600 : 0 }),
    visibleBox: () => {
      const m = instance.current;
      const node = container.current;
      if (!m || !node) return null;
      const p = padding();
      const w = node.clientWidth, h = node.clientHeight;
      // the part not under the panel, with a margin
      const x0 = p.left + (w - p.left - p.right) * 0.1, x1 = w - p.right - (w - p.left - p.right) * 0.1;
      const y0 = p.top + (h - p.top - p.bottom) * 0.1, y1 = h - p.bottom - (h - p.top - p.bottom) * 0.1;
      const a = m.unproject([x0, y1]), b = m.unproject([x1, y0]);
      return normal([a.lng, a.lat], [b.lng, b.lat]);
    },
  }));

  /** draws the library maps that are in view, takes the others off, and says what the middle shows */
  const syncDetails = () => {
    const m = instance.current;
    if (!m || !m.getLayer("route-line")) return;
    const zoom = m.getZoom();
    const view = m.getBounds();
    const inView = (b: AtlasBox) => b[0] < view.getEast() && b[2] > view.getWest() && b[1] < view.getNorth() && b[3] > view.getSouth();
    const p = padding();
    const node = container.current!;
    const middle = m.unproject([(p.left + node.clientWidth - p.right) / 2, node.clientHeight / 2]);
    const holdsMiddle = (b: AtlasBox) => middle.lng >= b[0] && middle.lng <= b[2] && middle.lat >= b[1] && middle.lat <= b[3];
    // without the overview there is no style to draw into (its fonts and symbols), only paper
    const wanted = overview && zoom >= DETAIL_ZOOM ? latest.current.details.filter((d) => inView(d.bounds)) : [];
    const shown = wanted.sort((a, b) => Number(holdsMiddle(b.bounds)) - Number(holdsMiddle(a.bounds))).slice(0, MAX_DETAIL_MAPS);

    for (const [id, layers] of drawn.current) {
      if (shown.some((d) => d.itemId === id)) continue;
      layers.forEach((layer) => m.removeLayer(layer));
      m.removeSource(`detail-${id}`);
      protocol.tiles.delete(new LibrarySource(id).getKey());
      drawn.current.delete(id);
    }
    // land and roads go under every label, so the overview's names aren't cut off at a map's edge
    const firstLabel = m.getStyle().layers.find((layer) => layer.type === "symbol")?.id ?? "route-line";
    for (const { itemId } of shown) {
      if (drawn.current.has(itemId)) continue;
      const file = new LibrarySource(itemId);
      protocol.add(new PMTiles(file));
      const source = `detail-${itemId}`;
      m.addSource(source, { type: "vector", url: `pmtiles://${file.getKey()}` });
      const layers = detailLayers(source, DETAIL_ZOOM);
      layers.forEach((layer) => m.addLayer(layer, layer.type === "symbol" ? "route-line" : firstLabel));
      drawn.current.set(itemId, layers.map((layer) => layer.id));
    }
    const here = shown.find((d) => holdsMiddle(d.bounds));
    latest.current.onView(zoom < ROUGH_ZOOM ? { kind: "overview" } : here ? { kind: "detail", title: here.title } : { kind: "rough" });
  };

  // the map itself: built once
  useEffect(() => {
    const node = container.current;
    if (!node) return;
    let style;
    if (overview) {
      protocol.add(new PMTiles(new OverviewSource()));
      style = vectorStyle(`pmtiles://${OVERVIEW_KEY}`, attribution);
    } else style = blankStyle();
    const m = new maplibregl.Map({
      container: node,
      style,
      center: [10, 50],
      zoom: 3,
      minZoom: 1,
      maxZoom: 15,
      renderWorldCopies: false,
      maxBounds: [[-180, -MAX_LAT], [180, MAX_LAT]],
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      fadeDuration: 150,
    });
    m.touchZoomRotate.disableRotation();
    m.keyboard.enable();
    m.addControl(new maplibregl.ScaleControl({ unit: "metric", maxWidth: 110 }), "bottom-left");
    instance.current = m;
    const color = accent(node);

    m.on("load", () => {
      m.addSource("route", { type: "geojson", data: routeData(latest.current.route) });
      m.addLayer({ id: "route-line", type: "line", source: "route", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": ROUTE_COLOR, "line-width": 3 } });
      m.addSource("area", { type: "geojson", data: boxData(latest.current.box) });
      m.addLayer({ id: "area-fill", type: "fill", source: "area", paint: { "fill-color": color, "fill-opacity": 0.08 } });
      // a soft dark edge under the line, so light accents (dark themes) still read on the paper-coloured map
      m.addLayer({ id: "area-casing", type: "line", source: "area", paint: { "line-color": "#1e293b", "line-opacity": 0.35, "line-width": 4.5 } });
      m.addLayer({ id: "area-line", type: "line", source: "area", paint: { "line-color": color, "line-width": 2.5 } });
      syncDetails();
    });
    m.on("moveend", syncDetails);
    m.on("error", (event: { error?: { message?: string } }) => {
      const message = String(event?.error?.message ?? "");
      if (!/404|not found|AbortError/i.test(message)) onError?.(message);
    });

    // drawing an area: press, drag, release
    let start: [number, number] | null = null;
    let last: AtlasBox | null = null;
    const down = (e: MapMouseEvent) => {
      if (!latest.current.drawing || e.originalEvent.button !== 0) return;
      e.preventDefault();
      start = [e.lngLat.lng, e.lngLat.lat];
    };
    const move = (e: MapMouseEvent) => {
      if (!start) return;
      last = normal(start, [e.lngLat.lng, e.lngLat.lat]);
      latest.current.onBox(last);
    };
    const finish = (b: AtlasBox | null) => {
      start = null;
      last = null;
      // a click without a drag doesn't make an area
      if (b && b[2] - b[0] > 1e-4 && b[3] - b[1] > 1e-4) latest.current.onBox(b);
      latest.current.onDrawEnd();
    };
    const up = (e: MapMouseEvent) => {
      if (start) finish(normal(start, [e.lngLat.lng, e.lngLat.lat]));
    };
    // let go outside the map: the area ends where the pointer last was over it
    const upOutside = () => {
      if (start) finish(last);
    };
    m.on("mousedown", down);
    m.on("mousemove", move);
    m.on("mouseup", up);
    window.addEventListener("mouseup", upOutside);

    const observer = new ResizeObserver(() => m.resize());
    observer.observe(node);
    return () => {
      observer.disconnect();
      window.removeEventListener("mouseup", upOutside);
      markers.current.forEach((k) => k.remove());
      markers.current = [];
      m.remove();
      instance.current = null;
      protocol.tiles.delete(OVERVIEW_KEY);
      drawn.current.forEach((_layers, id) => protocol.tiles.delete(new LibrarySource(id).getKey()));
      drawn.current.clear();
    };
  }, [overview]);

  // a map was added to or deleted from the library
  const detailKey = details.map((d) => d.itemId).join();
  useEffect(syncDetails, [detailKey]);

  // drawing mode: the map doesn't pan while an area is drawn
  useEffect(() => {
    const m = instance.current;
    if (!m) return;
    if (drawing) m.dragPan.disable();
    else m.dragPan.enable();
    m.getCanvas().style.cursor = drawing ? "crosshair" : "";
  }, [drawing]);

  // the area and its corner handles
  useEffect(() => {
    const m = instance.current;
    if (!m) return;
    // not there yet: "load" adds it with the area of that moment
    (m.getSource("area") as GeoJSONSource | undefined)?.setData(boxData(box));

    if (!box) {
      markers.current.forEach((k) => k.remove());
      markers.current = [];
      return;
    }
    if (markers.current.length === 0) {
      markers.current = CORNERS.map((corner) => {
        const el = document.createElement("button");
        el.type = "button";
        el.className = "atlas-handle";
        el.setAttribute("aria-label", `${corner.label} of the area. use the arrow keys to move it`);
        const marker = new maplibregl.Marker({ element: el, draggable: true }).setLngLat([0, 0]).addTo(m);
        const moveTo = (lon: number, lat: number) => {
          const b = latest.current.box;
          if (!b) return;
          const other: [number, number] = [b[corner.x === 0 ? 2 : 0], b[corner.y === 1 ? 3 : 1]];
          latest.current.onBox(normal([lon, lat], other));
        };
        marker.on("drag", () => {
          const p = marker.getLngLat();
          moveTo(p.lng, p.lat);
        });
        el.addEventListener("keydown", (event) => {
          const b = latest.current.box;
          if (!b || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
          event.preventDefault();
          event.stopPropagation();
          const bounds = m.getBounds();
          const step = ((event.shiftKey ? 0.1 : 0.02) * (bounds.getNorth() - bounds.getSouth()));
          const lon = b[corner.x] + (event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0) / Math.max(Math.cos((b[corner.y] * Math.PI) / 180), 0.2);
          const lat = b[corner.y] + (event.key === "ArrowUp" ? step : event.key === "ArrowDown" ? -step : 0);
          moveTo(lon, lat);
          // the corner may now be another corner (dragged past the opposite side); keep focus on this one
        });
        return marker;
      });
    }
    CORNERS.forEach((corner, i) => markers.current[i]?.setLngLat([box[corner.x], box[corner.y]]));
  }, [box]);

  // a route to fit the area to
  useEffect(() => {
    (instance.current?.getSource("route") as GeoJSONSource | undefined)?.setData(routeData(route));
  }, [route]);

  return (
    <div className="absolute inset-0">
      <div ref={container} className="h-full w-full" aria-label="map of the world. drag to move, scroll or use plus and minus to zoom" role="region" />
    </div>
  );
});

export default AtlasMap;
