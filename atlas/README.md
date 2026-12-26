# fjord atlas: sources, licences and limits

Fjord Atlas (`fjord://atlas`, offroad mode) makes an offline map of an area you choose. This folder holds what it needs; `electron/atlas.cjs` does the work.

## files

| file | what it is |
| --- | --- |
| `sources.json` | the map source, the overview, the extractor pin and the limits. the one place to change any of them |
| `world.pmtiles` | the overview map Atlas shows while you choose an area: the whole world, zoom 0 to 5, 14.9 MB. only for finding your way; the saved map has the detail |
| `bin/` | the extractor (`pmtiles.exe`, go-pmtiles 1.31.2) and its licence. not in git: `node scripts/fetch-atlas-tools.cjs` downloads the pinned release and checks it |
| `../public/atlas/places.json` | the place index for "find a place" (9,004 towns, regions and peaks), built by `scripts/build-atlas-places.cjs` |

## the map source

- **What:** the Protomaps basemap (schema version 4.14.3) of OpenStreetMap, built with Planetiler 0.10.1. One clustered PMTiles v3 archive of the whole world, zoom 0 to 15, about 135 GB.
- **Where:** `https://data.source.coop/protomaps/openstreetmap/v4.pmtiles`, on Source Cooperative (Cloudflare in front of S3). It answers HTTP range requests (`Accept-Ranges: bytes`) and doesn't redirect.
- **How Atlas uses it:** Atlas never downloads the archive. `pmtiles extract` reads its directories and only the tiles inside the chosen area, in byte ranges, into a new small archive on this computer. A 4 × 3 km area of central Vienna at zoom 14 took 38 requests and about 3.4 MB.
- **Hotlinking:** the archive isn't used as a live map. Nothing is drawn from it directly. The [dataset page](https://source.coop/protomaps/openstreetmap) recommends exactly this kind of subset extraction and advises against hotlinking.
- **Data age:** the archive's OpenStreetMap data is from **31 March 2026**, its replication timestamp. The Protomaps documentation calls this mirror "an older build": it isn't refreshed daily. Every saved map states its own data date, read from the file, not assumed.
- **Terms:**
  - No API key, account or payment.
  - The dataset page sets no rate limits.
  - Source Cooperative's general terms page wasn't reachable when this was checked (26 December 2026).
  - Atlas keeps its load small: one job at a time and two parallel requests.

## safety rules (enforced in `electron/atlas.cjs`)

- **Source:** Only the source in `sources.json` (https, a fixed host, no credentials in the address), or a Protomaps map already in the library. A page sends only an area, a detail level, a name and a source id; never an address.
- **Partial reads only:** before the extractor runs, the source must answer a 127-byte range request with `206` and a PMTiles v3 header (clustered, vector tiles). A `200` (the whole file) is stopped at once and never read. Redirects aren't followed. Hosts that resolve to local or private network addresses are refused. No cookies or credentials are sent.
- **The extractor:**
  - Its sha-256 is checked against the pin before it runs.
  - It runs as its own process with a fixed path and an argument list. No shell is involved.
  - It gets a minimal environment: system folders and proxy settings only.
- **Limits:**
  - Standard detail (zoom 14) allows up to 10,000 km².
  - Detailed (zoom 15) allows up to 2,500 km².
  - At most 40,000 tiles at the top zoom level.
  - Each map is at most 300 MB. That stays within the library's 500 MB import limit and the 400 MB trip pack file limit.
  - Areas across the 180° line aren't supported.
- **Checks before saving:** the extract goes to `<userData>/atlas-work/<job>/`, then must pass:
  - `pmtiles verify`;
  - the app's own map reader: Protomaps v4, vector, clustered, the requested zoom and area;
  - 36 sampled tiles at four zoom levels, all present and readable.

  Only then is it copied into the library, with its source, date, licence, area, detail and sha-256.
- **Cleanup:** cancelling, failing, leaving offroad mode or quitting stops the extractor and removes the work folder. The work folder is also cleared at every start, in case of a crash.

## licences

- **OpenStreetMap data:** © OpenStreetMap contributors, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Saved maps and the overview are Produced Works; the credit is shown on every map and kept in each map's details.
- **Natural Earth:** public domain. Used in the basemap's low zooms and for the place index (version 5.1.2).
- **Protomaps basemap:**
  - schema and styles: BSD-3-Clause;
  - the build: [Protomaps](https://protomaps.com).
- **go-pmtiles:** BSD-3-Clause, © 2021 Protomaps LLC. Its licence ships next to the program (`bin/LICENSE-go-pmtiles.txt`).
  - Release: `go-pmtiles_1.31.2_Windows_x86_64.zip`, sha-256 `a658baa4…85a1`, which matches the digest GitHub publishes for the release.
  - Program: `pmtiles.exe`, sha-256 `5d6fe5b3…13db`.

## limits worth knowing

- A saved map stops at zoom 14 or 15. You can zoom closer, but the drawing only gets bigger, not more detailed.
- Making a map needs a connection, unless the area lies inside a Protomaps map that's already in the library. Atlas then cuts it from that map, with no download.
- The overview's coastlines and roads are rough at close zoom. It's for choosing, not for navigating.
- **Signing:**
  - `pmtiles.exe` is signed neither by Protomaps nor by Fjord Ranger.
  - On PCs with Smart App Control turned on, Windows may block it, just as it may block Fjord Ranger itself.
  - Atlas then reports that the map couldn't be made. It doesn't work around the block.

## updating

- **Source:** change `sources.json`. It's checked at startup: https only, the host must match, and the path must end in `.pmtiles`.
- **Extractor:**
  1. Update `extractor` in `sources.json`: version, both sha-256 sums from the GitHub release, and the release address.
  2. Run `node scripts/fetch-atlas-tools.cjs`.
- **Overview:**
  1. `pmtiles extract <source> world.pmtiles --maxzoom=5`
  2. `pmtiles verify world.pmtiles`
  3. Update `overview` in `sources.json`: size and sha-256.
- **Places:**
  1. Download the three Natural Earth 1:10m GeoJSON files named in `scripts/build-atlas-places.cjs`.
  2. Run `node scripts/build-atlas-places.cjs <folder>`.
