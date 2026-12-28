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
const LOW = Array.from({ length: 33 }, (_v, i) => i * 256);
// above that, the ranges each font really has glyphs for (at least 16; a nearly empty range would hide
// characters maplibre otherwise draws with a system font). left out: chinese, japanese, korean and yi,
// which maplibre always draws with a system font
const HIGH = {
  "Noto Sans Regular": [0x2100, 0x2300, 0x2400, 0x2500, 0x2600, 0x2700, 0x2800, 0x2b00, 0x2c00, 0x2d00, 0x2e00, 0xa400, 0xa500, 0xa600, 0xa700, 0xa800, 0xa900, 0xaa00, 0xab00, 0xfb00, 0xfc00, 0xfd00, 0xfe00],
  "Noto Sans Medium": [0x2100, 0x2300, 0x2400, 0x2600, 0x2700, 0x2c00, 0x2d00, 0x2e00, 0xa600, 0xa700, 0xa800, 0xa900, 0xaa00, 0xab00, 0xfb00, 0xfc00, 0xfd00, 0xfe00],
  "Noto Sans Italic": [0x2100, 0x2c00, 0x2d00, 0x2e00, 0xa600, 0xa700, 0xab00, 0xfe00],
};
// hindi, nepali, marathi: the map data carries these names already shaped, as private-use characters
// that only this font has. its low ranges are links to Noto Sans Regular, so those are copied from there
const DEVANAGARI = "Noto Sans Devanagari Regular v1";
const DEVANAGARI_SHAPED = [0xf500, 0xf600, 0xf700, 0xf800];
const DEVANAGARI_SHARED = [0, 0x2000]; // spaces, digits, punctuation
const rangeName = (start) => `${start}-${start + 255}`;
const SPRITES = ["light.json", "light.png", "light@2x.json", "light@2x.png"];

async function get(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

let total = 0;
async function save(font, range, into) {
  const data = await get(`${BASE}/fonts/${encodeURIComponent(font)}/${range}.pbf`);
  fs.writeFileSync(path.join(OUT, "fonts", into, `${range}.pbf`), data);
  total += data.length;
}
for (const font of FONTS) {
  const dir = path.join(OUT, "fonts", font);
  fs.mkdirSync(dir, { recursive: true });
  for (const range of [...LOW, ...HIGH[font]].map(rangeName)) await save(font, range, font);
}
fs.mkdirSync(path.join(OUT, "fonts", DEVANAGARI), { recursive: true });
for (const range of DEVANAGARI_SHAPED.map(rangeName)) await save(DEVANAGARI, range, DEVANAGARI);
for (const range of DEVANAGARI_SHARED.map(rangeName)) await save("Noto Sans Regular", range, DEVANAGARI);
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
    `- fonts/: ${FONTS.join(", ")}, glyph ranges 0–8447 and the higher ranges each font has glyphs for; ${DEVANAGARI} for shaped hindi, nepali and marathi names. SIL Open Font License 1.1 (fonts/OFL.txt)\n` +
    `- sprites/: light sprite sheet (v4), derived from MIT-licensed https://github.com/tangrams/icons\n\n` +
    `regenerate with: node scripts/maps/fetch-assets.mjs\n`,
);
console.log(`map assets: ${(total / 1024 / 1024).toFixed(2)} MB in ${OUT}`);
