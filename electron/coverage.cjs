// Does an offline map really cover a route? Checked from the tiles in the map file, never from a
// map's declared bounds alone.
//
// - the route is walked segment by segment (gaps between gpx track segments are not route) and
//   sampled every SAMPLE_KM
// - a point is covered by a map when that map has a usable tile there at its check zoom: the map's
//   own maximum zoom, capped at CHECK_ZOOM (the map view overzooms beyond that). usable means the
//   tile is in the file and its contents check out (tile-check.cjs): damaged, cut-off or empty
//   tiles never count, and a parent tile doesn't stand in for a missing detailed one
// - each map is judged on its own: the map view shows one map at a time, so a route is only fully
//   covered when one map has all of it. what several maps would cover together is reported too
// - maps that only go up to an overview zoom (below MIN_DETAIL_ZOOM) never count as route coverage

const fs = require("node:fs");
const library = require("./library.cjs");
const pmtilesFile = require("./pmtiles-file.cjs");
const tileCheck = require("./tile-check.cjs");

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

/** "ok" | "empty" | "missing" | "damaged" | "unsupported" for the tile under this point */
async function tileState(map, check, point, memo) {
  if (!inside(point, check.bounds)) return "missing";
  const [x, y] = tileXY(point[0], point[1], check.zoom);
  const key = `${check.zoom}/${x}/${y}`;
  if (memo.has(key)) return memo.get(key);
  const tile = map.meta.format === "pmtiles" ? await pmtilesFile.getTile(library.filePath(map.id), check.zoom, x, y) : library.mbtilesTile(map.id, check.zoom, x, y);
  let state;
  if (tile.missing) state = "missing";
  else if (tile.damaged) state = "damaged";
  else state = check.kind === "vector" ? tileCheck.vector(tile.bytes) : tileCheck.picture(tile.bytes);
  memo.set(key, state);
  return state;
}

/** gaps: runs of uncovered points, each joined to its covered neighbours so the dashes connect */
function gapsOf(runs, hits) {
  const gaps = [];
  let k = 0;
  for (const run of runs) {
    let gap = null;
    for (let i = 0; i < run.length; i++, k++) {
      if (hits[k]) {
        if (gap) {
          gap.push(run[i]);
          gaps.push(gap);
          gap = null;
        }
      } else {
        if (!gap) gap = i > 0 ? [run[i - 1]] : [];
        gap.push(run[i]);
      }
    }
    if (gap) gaps.push(gap);
  }
  return gaps.filter((g) => g.length > 1 || hits.length === 1);
}

/** how one map covers the route's sample points: { hits, covered, damaged, unsupported, empty } */
async function oneMap(map, runs) {
  const check = usable(map);
  const hits = [];
  let damaged = 0;
  let unsupported = 0;
  let empty = 0;
  const memo = new Map();
  for (const run of runs) {
    for (const point of run) {
      const state = check.ok ? await tileState(map, check, point, memo) : "missing";
      hits.push(state === "ok");
      if (state === "damaged") damaged++;
      if (state === "unsupported") unsupported++;
      if (state === "empty") empty++;
    }
  }
  const n = hits.length;
  return { hits, covered: n ? hits.filter(Boolean).length / n : 0, damaged, unsupported, empty, zoom: check.ok ? check.zoom : null };
}

function routeRuns(route) {
  const gpx = library.readGpx(fs.readFileSync(library.filePath(route.id), "utf8"), { withLine: true });
  return samples((gpx.parts ?? []).filter((p) => p.length > 0));
}

// ---------- cache: one entry per (route, map); keyed on the files as they are on disk ----------

const cache = new Map(); // key -> per-map result
const running = new Map(); // key -> promise
let notify = () => {};

function stamp(item) {
  let disk = "gone";
  try {
    const st = fs.statSync(library.filePath(item.id));
    disk = `${st.size}:${st.mtimeMs}`;
  } catch {
    // missing file: its own stamp
  }
  return `${item.id}:${disk}:${item.updatedAt ?? item.savedAt}:${item.meta?.error ? 1 : 0}`;
}

function start(key, route, map) {
  if (cache.has(key) || running.has(key)) return;
  running.set(
    key,
    (async () => oneMap(map, routeRuns(route)))()
      .catch(() => ({ hits: [], covered: 0, damaged: 0, unsupported: 0, empty: 0, zoom: null, error: true }))
      .then((result) => {
        cache.set(key, result);
        running.delete(key);
        while (cache.size > 300) cache.delete(cache.keys().next().value);
        notify();
        return result;
      }),
  );
}

/**
 * the summary for a route and a set of maps:
 * { best: mapId | null, covered (by the best map), together (by all maps combined),
 *   maps: [{ mapId, covered, damaged, unsupported, empty }] best first, gaps (of the best map), checked }
 */
function summarise(route, maps, results, runs) {
  const perMap = maps.map((m, i) => ({ mapId: m.id, covered: results[i].covered, damaged: results[i].damaged, unsupported: results[i].unsupported, empty: results[i].empty, error: results[i].error }));
  const order = perMap.map((_, i) => i).sort((a, b) => perMap[b].covered - perMap[a].covered);
  const bestIndex = order.length && perMap[order[0]].covered > 0 ? order[0] : -1;
  const n = Math.max(0, ...results.map((r) => r.hits.length));
  let together = 0;
  for (let k = 0; k < n; k++) if (results.some((r) => r.hits[k])) together++;
  return {
    best: bestIndex >= 0 ? perMap[bestIndex].mapId : null,
    covered: bestIndex >= 0 ? perMap[bestIndex].covered : 0,
    together: n ? together / n : 0,
    maps: order.map((i) => perMap[i]),
    checked: n,
    gaps: runs ? gapsOf(runs, bestIndex >= 0 ? results[bestIndex].hits : new Array(n).fill(false)) : [],
    error: results.some((r) => r.error) || undefined,
  };
}

/** the summary if every map's check is done; otherwise starts the checks and returns null (notify follows) */
function peek(route, maps) {
  const keys = maps.map((m) => `${stamp(route)}|${stamp(m)}`);
  keys.forEach((key, i) => start(key, route, maps[i]));
  if (!keys.every((k) => cache.has(k))) return null;
  return summarise(route, maps, keys.map((k) => cache.get(k)), null);
}

/** the summary with the best map's gaps, waiting for the checks (map view) */
async function get(route, maps) {
  const keys = maps.map((m) => `${stamp(route)}|${stamp(m)}`);
  keys.forEach((key, i) => start(key, route, maps[i]));
  const results = await Promise.all(keys.map((k) => cache.get(k) ?? running.get(k)));
  let runs = [];
  try {
    runs = routeRuns(route);
  } catch {
    runs = [];
  }
  return summarise(route, maps, results, runs);
}

/** forget every result (after a restore, when files may have been replaced in place) */
function clear() {
  cache.clear();
}

module.exports = { usable, peek, get, clear, tileXY, samples, CHECK_ZOOM, MIN_DETAIL_ZOOM, setOnChange: (fn) => (notify = fn) };
