// Downloads the label fonts (glyph ranges) and the sprite sheet the offline map style needs into
// public/cartography/, from a pinned commit of protomaps/basemaps-assets. Run once by a developer;
// the files are committed and ship inside the app, so the map never fetches anything at runtime.
//
//   node scripts/maps/fetch-assets.mjs
//
// licences: fonts SIL Open Font License (fonts/OFL.txt), sprites derived from MIT-licensed tangrams/icons

import fs from "node:fs";
import path from "node:path";

const COMMIT = "028c18f713baecad011301ff7a69acc39bcc2ae7"; // protomaps/basemaps-assets, 2025-10-31
const BASE = `https://raw.githubusercontent.com/protomaps/basemaps-assets/${COMMIT}`;
const OUT = path.resolve("public/cartography");
const FONTS = ["Noto Sans Regular", "Noto Sans Medium", "Noto Sans Italic"];
// latin, latin extended, ipa, greek, cyrillic, armenian … up to general punctuation and currency (0–8447)
const RANGES = Array.from({ length: 33 }, (_v, i) => `${i * 256}-${i * 256 + 255}`);
const SPRITES = ["light.json", "light.png", "light@2x.json", "light@2x.png"];

async function get(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

let total = 0;
for (const font of FONTS) {
  const dir = path.join(OUT, "fonts", font);
  fs.mkdirSync(dir, { recursive: true });
  for (const range of RANGES) {
    const data = await get(`${BASE}/fonts/${encodeURIComponent(font)}/${range}.pbf`);
    fs.writeFileSync(path.join(dir, `${range}.pbf`), data);
    total += data.length;
  }
}
fs.writeFileSync(path.join(OUT, "fonts", "OFL.txt"), await get(`${BASE}/fonts/OFL.txt`));
fs.mkdirSync(path.join(OUT, "sprites"), { recursive: true });
for (const name of SPRITES) {
  const data = await get(`${BASE}/sprites/v4/${name}`);
  fs.writeFileSync(path.join(OUT, "sprites", name), data);
  total += data.length;
}
fs.writeFileSync(
  path.join(OUT, "SOURCES.md"),
  `# map assets\n\nfrom https://github.com/protomaps/basemaps-assets at commit ${COMMIT}\n\n` +
    `- fonts/: ${FONTS.join(", ")}, glyph ranges 0–8447. SIL Open Font License 1.1 (fonts/OFL.txt)\n` +
    `- sprites/: light sprite sheet (v4), derived from MIT-licensed https://github.com/tangrams/icons\n\n` +
    `regenerate with: node scripts/maps/fetch-assets.mjs\n`,
);
console.log(`map assets: ${(total / 1024 / 1024).toFixed(2)} MB in ${OUT}`);
