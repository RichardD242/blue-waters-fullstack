// Does an offline map really cover a route? Checked from the tiles that exist in the map files,
// never from a map's declared bounds alone.
//
// - the route is walked segment by segment (gaps between gpx track segments are not route) and
//   sampled every SAMPLE_KM
// - a point is covered when a usable map has a tile there at its check zoom: the map's own maximum
//   zoom, capped at CHECK_ZOOM (the map view overzooms beyond that, so that is enough detail)
// - vector maps may leave out tiles that would be empty (tippecanoe and others do). A missing vector
//   tile counts as covered only if its parent tile exists and the point is inside the map's area.
//   picture (raster) maps have no such convention: a missing tile is missing
// - maps that only go up to an overview zoom (below MIN_DETAIL_ZOOM) never count as route coverage

const fs = require("node:fs");
const library = require("./library.cjs");
const pmtilesFile = require("./pmtiles-file.cjs");

const SAMPLE_KM = 0.1;
const CHECK_ZOOM = 14;
const MIN_DETAIL_ZOOM = 11;

const toRad = Math.PI / 180;
function km([lat1, lon1], [lat2, lon2]) {
  const a = Math.sin(((lat2 - lat1) * toRad) / 2) ** 2 + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(((lon2 - lon1) * toRad) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function tileXY(lat, lon, z) {
  const n = 2 ** z;
  const x = Math.min(n - 1, Math.max(0, Math.floor(((lon + 180) / 360) * n)));
  const r = Math.max(-85.0511, Math.min(85.0511, lat)) * toRad;
  const y = Math.min(n - 1, Math.max(0, Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n)));
  return [x, y];
}

/** can this library map be used to draw a route offline? { ok, kind, zoom } or { ok: false, reason } */
function usable(map) {
  const meta = map?.meta ?? {};
  if (!map?.available) return { ok: false, reason: "the map file is missing" };
  if (meta.error) return { ok: false, reason: meta.error };
  const bounds = meta.bounds;
  if (!Array.isArray(bounds) || bounds.length !== 4 || !bounds.every(Number.isFinite)) return { ok: false, reason: "this map has no valid area" };
  const maxzoom = Number(meta.maxzoom);
  if (!(maxzoom >= MIN_DETAIL_ZOOM)) return { ok: false, reason: `this map only goes up to zoom ${maxzoom}, too coarse for a route` };
  const vector = meta.format === "pmtiles" && meta.tileType === "mvt";
  return { ok: true, kind: vector ? "vector" : "raster", zoom: Math.min(maxzoom, CHECK_ZOOM), bounds };
}

/** points every SAMPLE_KM along each part of the route */
function samples(parts) {
  const out = [];
  for (const part of parts) {
    const run = [];
    for (let i = 0; i < part.length; i++) {
      if (i === 0) {
        run.push(part[0]);
        continue;
      }
      const a = part[i - 1];
      const b = part[i];
      const steps = Math.max(1, Math.ceil(km(a, b) / SAMPLE_KM));
      for (let s = 1; s <= steps; s++) run.push([a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps]);
    }
    if (run.length) out.push(run);
  }
  return out;
}

const inside = ([lat, lon], b) => lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3];

/** is there a tile for this point in this map? (memoised per tile) */
async function tileThere(map, check, point, memo) {
  if (!inside(point, check.bounds)) return false;
  const file = library.filePath(map.id);
  const [x, y] = tileXY(point[0], point[1], check.zoom);
  const key = `${map.id}/${check.zoom}/${x}/${y}`;
  if (memo.has(key)) return memo.get(key);
  let found;
  if (map.meta.format === "pmtiles") {
    found = await pmtilesFile.hasTile(file, check.zoom, x, y);
    if (!found && check.kind === "vector") {
      const [px, py] = tileXY(point[0], point[1], check.zoom - 1);
      found = await pmtilesFile.hasTile(file, check.zoom - 1, px, py); // an omitted empty tile
    }
  } else {
    found = library.hasMbtilesTile(map.id, check.zoom, x, y);
  }
  memo.set(key, found);
  return found;
}

/**
 * coverage of one route by a set of maps:
 * { covered: 0..1, checked: number of points, gaps: [[ [lat, lon], … ], …], zoom: {mapId: z}, mapIds }
 */
async function compute(route, maps) {
  const file = library.filePath(route.id);
  const gpx = library.readGpx(fs.readFileSync(file, "utf8"), { withLine: true });
  const parts = (gpx.parts ?? []).filter((p) => p.length > 0);
  const usableMaps = maps.map((m) => ({ map: m, check: usable(m) })).filter((u) => u.check.ok);
  const memo = new Map();
  let total = 0;
  let hit = 0;
  const gaps = [];
  const used = new Set();
  for (const run of samples(parts)) {
    // a stretch without map: from the last covered point to the next covered one
    let gap = null;
    for (let i = 0; i < run.length; i++) {
      const point = run[i];
      total++;
      let ok = false;
      for (const { map, check } of usableMaps) {
        if (await tileThere(map, check, point, memo)) {
          ok = true;
          used.add(map.id);
          break;
        }
      }
      if (ok) {
        hit++;
        if (gap) {
          gap.push(point);
          gaps.push(gap);
          gap = null;
        }
      } else {
        if (!gap) gap = i > 0 ? [run[i - 1]] : [];
        gap.push(point);
      }
    }
    if (gap) gaps.push(gap);
  }
  return {
    covered: total ? hit / total : 0,
    checked: total,
    gaps: gaps.filter((g) => g.length > 1 || total === 1),
    zoom: Object.fromEntries(usableMaps.map((u) => [u.map.id, u.check.zoom])),
    mapIds: [...used],
  };
}

// ---------- cache: packs ask synchronously; the answer is "checking" until the tiles were read ----------

const cache = new Map(); // key -> result
const running = new Map(); // key -> promise
let notify = () => {};

const stamp = (item) => `${item.id}:${item.size}:${item.updatedAt ?? item.savedAt}:${item.available ? 1 : 0}`;
const keyFor = (route, maps) => `${stamp(route)}|${maps.map(stamp).sort().join(",")}`;

/** the result if known; otherwise starts the check and returns null (call again after notify) */
function peek(route, maps) {
  const key = keyFor(route, maps);
  if (cache.has(key)) return cache.get(key);
  if (!running.has(key)) {
    running.set(
      key,
      compute(route, maps)
        .catch(() => ({ covered: 0, checked: 0, gaps: [], zoom: {}, mapIds: [], error: true }))
        .then((result) => {
          cache.set(key, result);
          running.delete(key);
          if (cache.size > 200) cache.delete(cache.keys().next().value);
          notify();
          return result;
        }),
    );
  }
  return null;
}

/** the result, waiting for it if needed (map view) */
async function get(route, maps) {
  const key = keyFor(route, maps);
  if (cache.has(key)) return cache.get(key);
  peek(route, maps);
  return running.get(key);
}

module.exports = { usable, peek, get, compute, tileXY, CHECK_ZOOM, MIN_DETAIL_ZOOM, setOnChange: (fn) => (notify = fn) };
