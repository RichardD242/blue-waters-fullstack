// Builds public/atlas/places.json, the place index Fjord Atlas searches on this computer.
// Input: Natural Earth 1:10m GeoJSON (public domain, https://www.naturalearthdata.com), version 5.1.2
// from https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2/geojson:
//   ne_10m_populated_places_simple.geojson, ne_10m_geography_regions_polys.geojson,
//   ne_10m_geography_regions_elevation_points.geojson
// Usage: node scripts/build-atlas-places.cjs <folder with those files>
//
// Each place is [name, kind, where, west, south, east, north, rank]: a box to show, not just a point,
// so choosing a place frames a sensible first area. rank: lower is more prominent.
const fs = require("node:fs");
const path = require("node:path");

const dir = process.argv[2];
if (!dir) throw new Error("usage: node scripts/build-atlas-places.cjs <natural earth geojson folder>");
const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, `${name}.geojson`), "utf8")).features;
const round = (n) => Math.round(n * 1e4) / 1e4;
const KM_LAT = 1 / 111.32;

/** a box of about `km` across around a point */
function around(lon, lat, km) {
  const dLat = (km / 2) * KM_LAT;
  const dLon = dLat / Math.max(Math.cos((lat * Math.PI) / 180), 0.2);
  return [round(lon - dLon), round(lat - dLat), round(lon + dLon), round(lat + dLat)];
}

function boxOf(geometry) {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  const visit = (c) => {
    if (typeof c[0] === "number") {
      w = Math.min(w, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1]); n = Math.max(n, c[1]);
    } else c.forEach(visit);
  };
  visit(geometry.coordinates);
  return [round(w), round(s), round(e), round(n)];
}

const places = [];
const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
// natural earth writes some region names in capitals ("ALPS"); show them as names
const titled = (s) => (s === s.toUpperCase() && /[A-Z]{3}/.test(s) ? s.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase()) : s);
const SKIP = new Set(["continent", "dragons-be-here"]);

for (const f of read("ne_10m_populated_places_simple")) {
  const p = f.properties;
  const name = clean(p.name);
  if (!name) continue;
  const pop = Number(p.pop_max) || 0;
  const km = pop > 5e6 ? 30 : pop > 1e6 ? 18 : pop > 2e5 ? 10 : 6;
  const where = [clean(p.adm1name), clean(p.adm0name)].filter((x, i, a) => x && a.indexOf(x) === i && x !== name).join(", ");
  places.push([name, "town", where, ...around(p.longitude, p.latitude, km), Number(p.scalerank) || 10]);
}

const REGION_KINDS = { "Range/mtn": "mountains", Peninsula: "peninsula", Plateau: "plateau", Island: "island", "Island group": "islands", Valley: "valley", Plain: "plain", Basin: "basin", Desert: "desert", Coast: "coast", Lowland: "lowland", Wetlands: "wetlands", Tundra: "tundra", Delta: "delta", Gorge: "gorge", Geoarea: "area", Foothills: "foothills", Isthmus: "isthmus", Cape: "cape", "Pen/cape": "peninsula", Lake: "lake", Depression: "depression" };
for (const f of read("ne_10m_geography_regions_polys")) {
  const p = f.properties;
  const name = titled(clean(p.NAME));
  if (!name || !f.geometry || SKIP.has(clean(p.FEATURECLA).toLowerCase())) continue;
  const kind = REGION_KINDS[clean(p.FEATURECLA)] ?? clean(p.FEATURECLA).toLowerCase() ?? "area";
  const box = boxOf(f.geometry);
  if (box[2] - box[0] > 180) continue; // crosses the antimeridian; atlas can't select those
  places.push([name, kind, [clean(p.SUBREGION), clean(p.REGION)].filter(Boolean)[0] ?? "", ...box, Number(p.SCALERANK) || 10]);
}

for (const f of read("ne_10m_geography_regions_elevation_points")) {
  const p = f.properties;
  const name = clean(p.name);
  if (!name || p.featurecla !== "mountain") continue;
  const where = [p.elevation ? `${Math.round(p.elevation)} m` : "", clean(p.nation1)].filter(Boolean).join(", ");
  places.push([name, "peak", where, ...around(p.long_x, p.lat_y, 8), Number(p.scalerank) || 10]);
}

places.sort((a, b) => a[7] - b[7] || a[0].localeCompare(b[0]));
const out = path.resolve(__dirname, "..", "public", "atlas", "places.json");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ source: "Natural Earth 1:10m, version 5.1.2 (public domain)", places }));
console.log(`${places.length} places, ${fs.statSync(out).size} bytes -> ${out}`);
