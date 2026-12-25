// Builds the bundled offline map region from a pinned Protomaps basemap build and records it in
// maps/catalog.json (size, sha-256, data date, coverage). Run by a developer, not by the app.
//
//   node scripts/maps/build-region.mjs            # uses the pinned build below
//   PMTILES=C:/path/to/pmtiles.exe node scripts/maps/build-region.mjs
//
// The extract is cut with the official pmtiles cli over https range requests; nothing else is
// downloaded. Protomaps builds roll off after about two months: to rebuild later, pick a current
// build from https://build-metadata.protomaps.dev/builds.json and update BUILD (and its version).
//
// data: © OpenStreetMap contributors (ODbL 1.0), Natural Earth (public domain), via Protomaps

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

const BUILD = "20261224"; // basemap version 4.15.2, osm data 2026-12-24
const CLI_VERSION = "1.31.2";
const CLI_SHA256 = "a658baa4d7e55020aef6ca17bd9ff9faa1582671266b36f58c52db0ac8e785a1"; // windows x86_64 zip
const REGIONS = [
  {
    id: "innsbruck",
    name: "Innsbruck and surroundings",
    // the city, the inn valley, the nordkette to the north and patscherkofel to the south
    bbox: [11.3, 47.2, 11.5, 47.33],
  },
];

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1")), "..", "..");
const outDir = path.join(root, "maps", "regions");
const catalogFile = path.join(root, "maps", "catalog.json");

async function cli() {
  if (process.env.PMTILES) return process.env.PMTILES;
  if (process.platform !== "win32") throw new Error("set PMTILES to a pmtiles cli (https://github.com/protomaps/go-pmtiles/releases)");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pmtiles-cli-"));
  const zip = path.join(dir, "pmtiles.zip");
  const url = `https://github.com/protomaps/go-pmtiles/releases/download/v${CLI_VERSION}/go-pmtiles_${CLI_VERSION}_Windows_x86_64.zip`;
  const data = Buffer.from(await (await fetch(url)).arrayBuffer());
  if (crypto.createHash("sha256").update(data).digest("hex") !== CLI_SHA256) throw new Error("pmtiles cli checksum mismatch");
  fs.writeFileSync(zip, data);
  execFileSync("powershell", ["-NoProfile", "-Command", `Expand-Archive -Force '${zip}' '${dir}'`]);
  return path.join(dir, "pmtiles.exe");
}

const exe = await cli();
fs.mkdirSync(outDir, { recursive: true });
const catalog = { format: 1, regions: [] };
for (const region of REGIONS) {
  const file = path.join(outDir, `${region.id}.pmtiles`);
  const temp = `${file}.part`;
  execFileSync(exe, ["extract", `https://build.protomaps.com/${BUILD}.pmtiles`, temp, `--bbox=${region.bbox.join(",")}`], { stdio: "inherit" });
  const header = JSON.parse(execFileSync(exe, ["show", temp, "--header-json"]).toString());
  const meta = JSON.parse(execFileSync(exe, ["show", temp, "--metadata"]).toString());
  fs.renameSync(temp, file);
  const bytes = fs.readFileSync(file);
  catalog.regions.push({
    id: region.id,
    name: region.name,
    file: `${region.id}.pmtiles`,
    source: "bundled",
    size: bytes.length,
    sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
    bounds: header.bounds ?? region.bbox,
    minzoom: header.minzoom ?? header.min_zoom ?? 0,
    maxzoom: header.maxzoom ?? header.max_zoom ?? 15,
    dataDate: String(meta["planetiler:osm:osmosisreplicationtime"] ?? "").slice(0, 10),
    basemap: { build: BUILD, version: meta.version ?? "" },
    attribution: "© OpenStreetMap contributors",
    license: "OpenStreetMap data: ODbL 1.0. Natural Earth: public domain. Basemap schema and build: Protomaps.",
  });
  console.log(`${region.id}: ${(bytes.length / 1024 / 1024).toFixed(2)} MB`);
}
fs.writeFileSync(catalogFile, JSON.stringify(catalog, null, 2) + "\n");
console.log(`catalog: ${catalogFile}`);
