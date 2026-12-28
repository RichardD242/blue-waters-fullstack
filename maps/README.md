# fjord maps data

Offline map regions that ship with Fjord Ranger, and how they are made.

## what is here

- `regions/innsbruck.pmtiles`: Innsbruck and surroundings (11.30–11.50 E, 47.20–47.33 N, zoom 0–15),
  about 15 × 14 km: the city, the Inn valley, the Nordkette and Patscherkofel. 8,035,466 bytes (7.7 MB as the app shows it).
- `catalog.json`: every region the app offers, with its size, SHA-256, coverage and data date. The app
  verifies size and checksum before a region becomes a map. Only regions listed here are offered.

The sample trip pack's route is a made-up demo line inside this region, not a trail.

## where the data comes from

- map data: © OpenStreetMap contributors, available under the Open Database License (ODbL 1.0),
  https://www.openstreetmap.org/copyright. The credit is shown on every map.
- low-zoom land and water: Natural Earth (public domain).
- the tile build and its layer schema: Protomaps basemap (https://docs.protomaps.com/basemaps/downloads),
  daily build `20261224` (basemap version 4.15.2, OSM data of 2026-12-24).
- names in Hindi, Nepali and Marathi are stored already shaped, for one special font (Noto Sans Devanagari Regular v1), which is bundled too.
- label fonts and the symbol sheet: `public/cartography/` (see `SOURCES.md` there; SIL Open Font
  License and MIT-derived icons).

Nothing is downloaded from OpenStreetMap's tile servers, and nothing is fetched at runtime.

## rebuilding

```bash
node scripts/maps/fetch-assets.mjs     # fonts and sprites into public/cartography/
node scripts/maps/build-region.mjs     # cuts regions/*.pmtiles with the pmtiles cli, writes catalog.json
```

`build-region.mjs` downloads the pinned `pmtiles` command line tool (checked against its published
SHA-256) and cuts the extract from the pinned Protomaps build over HTTPS range requests, so only the
region itself is transferred. Protomaps keeps daily builds for about two months; to rebuild later,
choose a current build from https://build-metadata.protomaps.dev/builds.json and update `BUILD` in
the script. Keep the basemap major version at 4, which is what the app's style draws.

## adding a region later

Add it to `REGIONS` in the script and rebuild. A region that should be downloaded instead of bundled
gets `"source": "url"` and an `https` `url` to a published file (for example a GitHub release asset).
Only add a url once that file really exists, with the size and SHA-256 the script recorded.

## not included yet

Contour lines. Austria's 10 m terrain model (basemap.at / geoland, CC BY 4.0) is a candidate for a
small, clipped contour layer, but it isn't part of this release: the map is a general basemap, not a
topographic hiking map.
