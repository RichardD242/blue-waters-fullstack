// The look of fjord maps: the protomaps basemap layers (OpenStreetMap data) in colours closer to a
// printed outdoor map. Warm paper land, soft greens for woods and meadows, calm water, quiet roads,
// and footpaths that are actually visible. Everything the style needs (glyphs, sprites) ships inside
// the app under /cartography; nothing is fetched from the internet.
import { layers, namedFlavor, type Flavor } from "@protomaps/basemaps";
import type { LayerSpecification, StyleSpecification } from "maplibre-gl";

const light = namedFlavor("light");

export const FJORD_FLAVOR: Flavor = {
  ...light,
  background: "#ece8df",
  earth: "#f1eee6",
  park_a: "#dde7cf",
  park_b: "#d3e0c2",
  wood_a: "#d6e3c6",
  wood_b: "#c9dab5",
  scrub_a: "#e3e8d3",
  scrub_b: "#dbe3c8",
  glacier: "#f4f7f9",
  sand: "#ece5d1",
  beach: "#ece5d1",
  pedestrian: "#ebe6da",
  hospital: "#ece4df",
  industrial: "#e5e2db",
  school: "#ede6dc",
  zoo: "#dce6d1",
  aerodrome: "#e6e3dc",
  military: "#e6e1d8",
  water: "#a9c7d6",
  buildings: "#dcd5c9",
  pier: "#e3ddd2",
  minor_service_casing: "#ddd4c4",
  minor_casing: "#ddd4c4",
  link_casing: "#d8cdb9",
  major_casing_late: "#d2c5ad",
  highway_casing_late: "#cdb58c",
  major_casing_early: "#d2c5ad",
  highway_casing_early: "#cdb58c",
  other: "#a27b5c",
  minor_service: "#fbf9f4",
  minor_a: "#f7f4ec",
  minor_b: "#ffffff",
  link: "#fffdf7",
  major: "#fffaf0",
  highway: "#f7e2b8",
  railway: "#8d918f",
  boundaries: "#b7a9c2",
  bridges_other_casing: "#ddd4c4",
  bridges_minor_casing: "#ddd4c4",
  bridges_link_casing: "#d8cdb9",
  bridges_major_casing: "#d2c5ad",
  bridges_highway_casing: "#cdb58c",
  bridges_other: "#a27b5c",
  bridges_minor: "#ffffff",
  bridges_link: "#fffdf7",
  bridges_major: "#fffaf0",
  bridges_highway: "#f7e2b8",
  roads_label_minor: "#7d746b",
  roads_label_minor_halo: "#f7f4ec",
  roads_label_major: "#6f665d",
  roads_label_major_halo: "#fffaf0",
  ocean_label: "#4f7487",
  subplace_label: "#6f675e",
  subplace_label_halo: "#f1eee6",
  city_label: "#3b3631",
  city_label_halo: "#f1eee6",
  state_label: "#9a9085",
  state_label_halo: "#f1eee6",
  country_label: "#8a8077",
  address_label: "#8a8178",
  address_label_halo: "#f1eee6",
  landcover: {
    grassland: "#e2e9d0",
    barren: "#ece6d6",
    urban_area: "#e7e2d8",
    farmland: "#ebe8d5",
    glacier: "#f4f7f9",
    scrub: "#dfe6cc",
    forest: "#d2e0c1",
  },
};

/** footpaths and tracks: a thin brown dashed line, as on a hiking map */
function tuned(list: LayerSpecification[]): LayerSpecification[] {
  return list.map((layer) => {
    if ((layer.id === "roads_other" || layer.id === "roads_bridges_other") && layer.type === "line") {
      return {
        ...layer,
        minzoom: 12.5,
        paint: {
          ...layer.paint,
          "line-color": FJORD_FLAVOR.other,
          "line-dasharray": [2.2, 1.2],
          "line-width": ["interpolate", ["exponential", 1.6], ["zoom"], 13, 0.6, 16, 1.5, 20, 4],
          // quiet in town at middle zoom, clear when you look closely
          "line-opacity": ["interpolate", ["linear"], ["zoom"], 12.5, 0.35, 14.5, 0.75, 16, 0.95],
        },
      } as LayerSpecification;
    }
    if (layer.id === "water_stream" && layer.type === "line") {
      return { ...layer, paint: { ...layer.paint, "line-width": ["interpolate", ["linear"], ["zoom"], 12, 0.4, 16, 1.4] } } as LayerSpecification;
    }
    return layer;
  });
}

/** absolute base for files inside the app (fjord://<page>), so the map's workers find them too */
export const appBase = () => `${window.location.protocol}//${window.location.host}`;

export function vectorStyle(sourceUrl: string, attribution: string): StyleSpecification {
  return {
    version: 8,
    glyphs: `${appBase()}/cartography/fonts/{fontstack}/{range}.pbf`,
    sprite: `${appBase()}/cartography/sprites/light`,
    sources: { protomaps: { type: "vector", url: sourceUrl, attribution } },
    layers: tuned(layers("protomaps", FJORD_FLAVOR, { lang: "de" })),
  };
}

/** the same drawing for a second map laid over the first, from a zoom level on (no paper: that's already there) */
export function detailLayers(source: string, fromZoom: number): LayerSpecification[] {
  return tuned(layers(source, FJORD_FLAVOR, { lang: "de" }))
    .filter((layer) => layer.type !== "background")
    .map((layer) => ({ ...layer, id: `${source}-${layer.id}`, minzoom: Math.max(layer.minzoom ?? 0, fromZoom) }) as LayerSpecification);
}

export function rasterStyle(tilesUrl: string, bounds: number[], minzoom: number, maxzoom: number, attribution: string): StyleSpecification {
  return {
    version: 8,
    sources: {
      raster: {
        type: "raster",
        tiles: [tilesUrl],
        tileSize: 256,
        bounds: bounds as [number, number, number, number],
        minzoom,
        maxzoom,
        attribution,
      },
    },
    layers: [
      { id: "paper", type: "background", paint: { "background-color": FJORD_FLAVOR.background } },
      { id: "raster", type: "raster", source: "raster" },
    ],
  };
}

/** no map: a calm empty paper, the route alone */
export function blankStyle(): StyleSpecification {
  return { version: 8, sources: {}, layers: [{ id: "paper", type: "background", paint: { "background-color": FJORD_FLAVOR.background } }] };
}

/** route colours: a restrained red, as on alpine club maps; stretches without map are slate and dashed */
export const ROUTE_COLOR = "#b23a2a";
export const GAP_COLOR = "#5f6b73";
