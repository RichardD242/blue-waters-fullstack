// The app's own main-process modules in a temporary profile: npm test
// Search, separate environments, local files, does a map cover a route, trip packs, and Atlas's
// decisions that need no window. No internet needed. (The packaged app: packaged.mjs.)
const { app } = require("electron");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

// the profile is in use until the very end, so each run clears away the one before it
for (const old of fs.readdirSync(os.tmpdir())) if (old.startsWith("fjord-core-")) fs.rmSync(path.join(os.tmpdir(), old), { recursive: true, force: true });
const root = fs.mkdtempSync(path.join(os.tmpdir(), "fjord-core-"));
app.setPath("userData", path.join(root, "profile"));
fs.mkdirSync(path.join(root, "profile"));

const module_ = (name) => require(path.join(__dirname, "..", "electron", name));
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail !== "" ? ` (${detail})` : ""}`);
};

async function run() {
  const store = module_("store.cjs");
  const library = module_("library.cjs");
  const packs = module_("packs.cjs");
  const hybrid = module_("search/hybrid.cjs");
  const maps = module_("maps.cjs");
  const coverage = module_("coverage.cjs");
  const atlas = module_("atlas.cjs");
  library.setOnChange((item, removed) => removed && packs.forgetItem(item.id));
  const file = (name, data) => {
    fs.writeFileSync(path.join(root, name), data);
    return path.join(root, name);
  };

  // ---------- environments stay apart, private mode keeps nothing ----------
  store.addVisit("bluewaters", { url: "https://tides.example/harbour", title: "harbour tides" });
  store.addVisit("whitehighlands", { url: "https://snow.example/ridge", title: "ridge snow report" });
  store.addHistory("military", "secret query");
  store.addVisit("military", { url: "https://secret.example/", title: "secret page" });
  hybrid.reindex("bluewaters", "all");
  hybrid.reindex("whitehighlands", "all");
  const titles = (q, key) => hybrid.searchLocal(q, key).results.map((r) => r.title);
  check("a visit is found in its own environment", titles("harbour", "bluewaters").includes("harbour tides"));
  check("and not in the other one", titles("harbour", "whitehighlands").length === 0 && titles("ridge", "bluewaters").length === 0);
  check("private mode keeps and finds nothing", store.getVisits("military").length === 0 && titles("secret", "military").length === 0 && titles("secret", "bluewaters").length === 0);

  // ---------- where a search goes ----------
  check("an address opens the website", hybrid.resolve("example.com").url === "https://example.com");
  check("offroad mode searches this device first", hybrid.resolve("hut opening times", "auto", "offroad").kind === "local");
  check("a query can't break the index", Array.isArray(hybrid.searchLocal('"* OR ) NEAR(', "bluewaters").results));

  // ---------- a long history stays fast ----------
  store.mergeVisits("bluewaters", Array.from({ length: 5000 }, (_v, i) => ({ url: `https://site${i % 97}.example/page/${i}`, title: `trail report ${i} ${["ridge", "lake", "hut", "pass"][i % 4]}`, time: Date.now() - i * 60_000 })));
  let from = performance.now();
  hybrid.reindex("bluewaters", "all");
  const indexed = performance.now() - from;
  from = performance.now();
  for (const q of ["ridge", "trail report 42", "lake", "nothing like this"]) hybrid.searchLocal(q, "bluewaters");
  const searched = (performance.now() - from) / 4;
  check("5,000 visits: indexed under 1.5 s, searched under 100 ms", indexed < 1500 && searched < 100, `${indexed.toFixed(0)} ms, ${searched.toFixed(1)} ms each`);

  // ---------- local files ----------
  const added = await library.importFiles([file("hut.txt", "the Falkenhütte opens in June"), file("notes.md", "# gear\nice axe"), file("tool.exe", "MZ")]);
  hybrid.reindexLibrary();
  check("text files join the library, programs don't", added.added.length === 2 && added.failed.length === 1);
  check("the text inside is found, from both environments", titles("Falkenhütte", "bluewaters").includes("hut") && titles("Falkenhütte", "whitehighlands").includes("hut"));

  // ---------- does a map cover a route ----------
  const sample = await packs.createSample();
  const settled = async (id) => {
    for (let i = 0; i < 200 && packs.get(id).readiness === "checking"; i++) await new Promise((r) => setTimeout(r, 50));
    return packs.get(id);
  };
  const pack = await settled(sample.id);
  const map = pack.resources.find((r) => r.kind === "map");
  const route = pack.resources.find((r) => r.kind === "route");
  const covered = await coverage.get(route, [map]);
  check("the sample pack is ready: its map has the whole route", pack.readiness === "ready" && covered.covered === 1, `${covered.checked} points`);

  // a map cut short, and one with its tiles overwritten
  const original = fs.readFileSync(library.filePath(map.id));
  const cut = (await library.importFiles([file("cut.pmtiles", original.subarray(0, 3_000_000))])).added[0];
  check("a cut-off map says it's incomplete", /incomplete/.test(library.get(cut.id).meta.error));
  const wiped = Buffer.from(original);
  wiped.fill(0, 200_000);
  const bad = (await library.importFiles([file("wiped.pmtiles", wiped)])).added[0];
  const none = coverage.usable(library.get(bad.id)).ok ? await coverage.get(route, [library.get(bad.id)]) : { covered: 0 };
  check("damaged tiles never count as coverage", none.covered < 1, none.covered);

  // ---------- atlas: is this area already here ----------
  const area = { bbox: map.meta.bounds, detail: "detailed" };
  const other = packs.create({ name: "other" });
  check("the same area and detail is recognised", (await atlas.existing(area, { packs }))?.id === map.id);
  check("another detail or area is not", (await atlas.existing({ ...area, detail: "standard" }, { packs })) === null && (await atlas.existing({ ...area, bbox: [11.31, 47.2, 11.5, 47.33] }, { packs })) === null);
  check("a damaged map is never offered", ![cut.id, bad.id].includes((await atlas.existing(area, { packs }))?.id));
  const copy = await library.addFile(library.filePath(map.id), { title: "a second copy" });
  check("with two copies, the one in the pack is offered", (await atlas.existing({ ...area, packId: sample.id }, { packs })).id === map.id);
  const started = await atlas.start({ ...area, sourceId: "protomaps-osm", packId: other.id }, { packs });
  check("it isn't made again", !started.ok && Boolean(started.existing));
  await library.remove(copy.id);

  packs.addItems(other.id, [map.id, map.id]);
  packs.addItems(other.id, [map.id]);
  check("a pack holds a map once, under the same id", packs.get(other.id).items.filter((i) => i === map.id).length === 1);
  packs.removeItem(other.id, map.id);
  check("taking it out keeps the file and the other pack", library.get(map.id).available && packs.get(sample.id).items.includes(map.id));

  // ---------- atlas: words for what went wrong ----------
  const says = (output, local = false) => atlas.explain(output, "", local);
  check("a damaged local map isn't called a lost connection", /damaged or incomplete/.test(says("Failed to extract, EOF", true)) && /connection/.test(says("Failed to extract, EOF")));
  check("numbers in the progress line aren't server errors", !/busy|refused/.test(says("fetching chunks 23% (503 kB/2.1 MB, 404 kB/s)\nFailed to extract, unexpected EOF")));
  check("real server errors are", /busy/.test(says("HTTP error: 503")) && /refused/.test(says("HTTP error: 404")));

  // ---------- sharing a pack ----------
  const shared = path.join(root, "trip.fjordpack");
  const out = await packs.exportTo(sample.id, shared);
  const before = library.list().filter((i) => i.kind === "map").length;
  const back = await packs.importFrom(shared);
  const again = await settled(back.pack.id);
  check("a shared pack comes back whole and ready", out.ok && back.ok && back.skipped === 0 && again.readiness === "ready" && again.checklist.length === 3);
  check("its map isn't stored twice", library.list().filter((i) => i.kind === "map").length === before && again.items.includes(map.id));
  await library.remove(map.id);
  check("a deleted map leaves every pack, and they aren't ready any more", !packs.get(sample.id).items.includes(map.id) && packs.get(sample.id).readiness !== "ready" && packs.get(back.pack.id).readiness !== "ready");

  // ---------- every font the map style names is in the app ----------
  const { layers, namedFlavor } = await import("@protomaps/basemaps");
  const fonts = new Set(JSON.stringify(layers("m", namedFlavor("light"), { lang: "de" })).match(/Noto Sans[\w ]*/g));
  const missing = [...fonts].filter((f) => !fs.existsSync(path.join(__dirname, "..", "public", "cartography", "fonts", f, "0-255.pbf")));
  check("every map font is bundled", fonts.size >= 4 && missing.length === 0, missing.join(", ") || [...fonts].join(", "));

  await library.closeFiles();
  module_("localindex.cjs").close();
}

app.whenReady().then(async () => {
  await run().catch((error) => check("ran to the end", false, error.stack));
  console.log(failed ? `${failed} failed` : "all passed");
  app.exit(failed ? 1 : 0);
});
