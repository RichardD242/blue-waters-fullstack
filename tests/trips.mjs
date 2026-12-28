// Trips in a real, packaged Fjord Ranger: node tests/trips.mjs <Fjord Ranger.exe> [scenario …]
//   trip      from open tabs to a ready pack, then restarted with no network: open trip, read, map, share
//   capture   stopping half way, going on, tabs asleep, private tabs and private mode stay out
//   repair    damaged and missing files are found, and the offered step fixes them
//   sample    first start to the sample trip, in White Highlands; keyboard; the sample goes completely
//   data      chrome import (from a made-up chrome profile), search, backup and restore
// Each scenario has its own temporary profile and its own website on this computer. No internet needed.
// "no network" is a dead proxy plus chromium's own offline switch, not a windows setting.
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { launch, newProfile, sleep, until } from "./drive.mjs";
import { startSite } from "./site.mjs";

const exe = path.resolve(process.argv[2] ?? "release/win-unpacked/Fjord Ranger.exe");
const chosen = process.argv.slice(3);
const shots = process.env.SHOTS && path.resolve(process.env.SHOTS);
const root = fs.mkdtempSync(path.join(os.tmpdir(), "fjord-trips-"));

let failed = 0;
const check = (scenario) => (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${scenario}: ${name}${detail !== "" ? ` (${typeof detail === "string" ? detail : JSON.stringify(detail)})` : ""}`);
};

const shot = async (page, name, width = 1280, height = 720) => {
  if (!shots) return;
  await page.front?.(); // chromium only draws the tab in view
  await page.size(width, height);
  await sleep(350);
  await page.shot(path.join(shots, `${name}.png`));
};
const tabsOf = (win) => win.run(() => window.electron.tabs.get().then((s) => s.tabs));
/** brings this page's tab to the front whenever a picture of it is taken */
const inFront = (page, win) => {
  page.front = async () => {
    const url = await page.run(() => location.href);
    const tab = (await tabsOf(win)).find((t) => t.url === url);
    if (tab) await win.run((t) => window.electron.tabs.activate(t), tab.id);
    await sleep(150);
  };
};
/** opens a website in a tab of its own, like someone who types the address */
async function browse(win, url, isPrivate = false) {
  const before = (await tabsOf(win)).length;
  await win.run((p) => window.electron.tabs.create({ private: p }), isPrivate);
  await until("a new tab", async () => (await tabsOf(win)).length > before);
  await win.run((u) => window.electron.tabs.navigate(u), url);
  await until(url, async () => (await tabsOf(win)).some((t) => t.url === url && !t.loading));
}
const packOf = (page, id) => page.run((i) => window.electron.packs.get(i), id);
const settled = (page, id) => until("the pack's check", async () => { const p = await packOf(page, id); return p?.readiness !== "checking" && p; });
const job = (page) => page.run(() => window.electron.capture.status());
const jobEnd = (page) => until("the pages", async () => { const j = await job(page); return j && j.state !== "saving" && j; }, 60_000);
const libraryOf = (page) => page.run(() => window.electron.library.list());
const go = (page, url) => page.run((u) => void window.electron.page.navigate(u), url).catch(() => {});
const text = (page, words) => until(`"${words}"`, async () => (await page.text()).includes(words));
const tick = (page, title) =>
  page.run((t) => {
    const row = [...document.querySelectorAll("label")].find((l) => l.innerText.includes(t));
    row.querySelector("input").click();
  }, title);

// chromium gets a proxy nobody listens on, also for addresses on this computer
const NO_CONNECTION = { args: ["--proxy-server=127.0.0.1:1", "--proxy-bypass-list=<-loopback>"], env: { HTTPS_PROXY: "http://127.0.0.1:1" } };
const ROUTE = `<?xml version="1.0"?><gpx version="1.1"><trk><name>To the hut</name><trkseg>${Array.from({ length: 30 }, (_v, i) => `<trkpt lat="${47.262 + i * 0.0006}" lon="${11.39 + i * 0.0008}"></trkpt>`).join("")}</trkseg></trk></gpx>`;

const scenarios = {
  async trip() {
    const ok = check("trip");
    const site = await startSite();
    const profile = newProfile(path.join(root, "trip"), { mode: "normal", name: "Anna" });
    const gpx = path.join(root, "route.gpx");
    fs.writeFileSync(gpx, ROUTE);
    let app = await launch(exe, { profile });
    let id;
    const shared = path.join(root, "hut.fjordpack");
    try {
      const page = await app.open("fjord://home");
      const win = await app.window();
      inFront(page, win);
      await text(page, "try a sample trip");
      ok("the home page of blue waters leads to trips", /plan a trip/.test(await page.text()));
      for (const p of ["/hut", "/bus?utm_source=x", "/guide.pdf", "/ticket", "/weather", "/login"]) await browse(win, site.url + p);
      await browse(win, `${site.url}/hut#later`);

      // ---------- open tabs into a new pack ----------
      await go(page, "fjord://packs?save=tabs");
      await text(page, "open websites");
      ok("each open website is listed once", /6 open websites/.test(await page.text()));
      ok("nothing is ticked beforehand", await page.run(() => ![...document.querySelectorAll("input[type=checkbox]")].some((c) => c.checked)));
      await page.click("choose all");
      await page.click("save 6 pages");
      await text(page, "give the trip a name first");
      await page.fill("name of the trip", "Falkenhütte");
      await shot(page, "save-tabs");
      await page.click("save 6 pages");
      const first = await jobEnd(page);
      id = first.packId;
      const by = (j, p) => j.pages.find((x) => x.url.includes(p));
      ok("the pages, the pdf and the pdf without .pdf are saved", ["/hut", "/bus", "/guide.pdf", "/ticket"].every((p) => by(first, p).state === "saved"), first.pages.map((p) => `${p.state} ${p.error}`));
      ok("a website's error page isn't passed off as saved", by(first, "/weather").state === "failed" && /503/.test(by(first, "/weather").error), by(first, "/weather").error);
      ok("a sign-in page is left out and says why", by(first, "/login").state === "failed" && /sign in/.test(by(first, "/login").error));
      await text(page, "couldn't be saved");
      await shot(page, "save-tabs-done");
      site.fixed = true;
      const weather = (await tabsOf(win)).find((t) => t.url.endsWith("/weather"));
      await win.run((t) => (window.electron.tabs.activate(t), window.electron.tabs.reload()), weather.id);
      await until("the weather page", async () => (await tabsOf(win)).find((t) => t.id === weather.id)?.title === "Mountain weather");
      await page.run(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "try again").click());
      const second = await until("the second try", async () => { const j = await jobEnd(page); return by(j, "/weather").state === "saved" && j; });
      ok("trying again saves what works now, and only that", by(second, "/login").state === "failed" && (await packOf(page, id)).items.length === 5);
      let items = await libraryOf(page);
      const kept = fs.readFileSync(path.join(profile, "library", `${items.find((i) => i.sourceUrl?.endsWith("/hut")).id}.mhtml`), "latin1");
      ok("pictures nobody scrolled to are saved too", /^Content-Location: .*\/late\.png/m.test(kept));
      ok("the addresses are kept", items.some((i) => i.sourceUrl === `${site.url}/hut` || i.sourceUrl === `${site.url}/hut#later`) && items.filter((i) => i.kind === "pdf").length === 2);

      // ---------- the same tabs again: nothing is saved twice ----------
      await page.click("choose other tabs");
      await text(page, "that copy is used");
      await page.run(() => window.electron.capture.tabs().then(async ({ tabs }) => window.electron.capture.start((await window.electron.packs.create({ name: "second" })).id, tabs.map((t) => t.id))));
      const again = await jobEnd(page);
      items = await libraryOf(page);
      ok("saved copies are used again", again.pages.filter((p) => p.state === "reused").length === 5 && items.length === 5, `${items.length} files`);
      await page.run(() => window.electron.capture.dismiss());

      // ---------- one page from the toolbar ----------
      const login = (await tabsOf(win)).find((t) => t.url.endsWith("/login"));
      await win.run((t) => window.electron.tabs.activate(t), login.id);
      const form = await app.tab(`${site.url}/login`);
      await form.run(() => { document.querySelector("[name=pw]").value = "hunter2-secret"; document.querySelector("[name=user]").value = "anna-typed"; });
      const single = await win.run(() => window.electron.tabs.saveOffline(null));
      const file = fs.readFileSync(path.join(profile, "library", `${single.item?.id}.mhtml`), "latin1");
      ok("one page can be saved on purpose, without what was typed into it", single.ok && !file.includes("hunter2-secret") && !file.includes("anna-typed"));
      await page.run((i) => window.electron.library.remove(i), single.item.id);

      const hut = (await tabsOf(win)).find((t) => t.url.endsWith("/hut"));
      ok("the toolbar knows the page is saved", Boolean(hut.saved));
      await win.run((t) => window.electron.tabs.activate(t), hut.id);
      await app.press(`${site.url}/hut`, "S", ["control"]);
      const menu = await app.tab("fjord://suggestions");
      await text(menu, "this page is saved");
      ok("ctrl+s on a website opens the save menu, with the packs", /Falkenhütte/.test(await menu.text()) && /choose open tabs/.test(await menu.text()));
      if (shots) {
        await menu.shot(path.join(shots, "menu-save.png"));
        await win.shot(path.join(shots, "window.png"));
      }
      await win.key("ArrowDown", { vk: 40 });
      await win.key("Enter", { vk: 13 });
      await until("the saved copy", async () => (await tabsOf(win)).find((t) => t.id === hut.id).url.startsWith("file:"));
      ok("and works with the arrow keys", true);

      // ---------- route, map, notes ----------
      await go(page, `fjord://packs/${id}`);
      await text(page, "ready offline");
      await shot(page, "pack-pages");
      await app.dialogs(null, gpx);
      await page.run((i) => window.electron.packs.addFiles(i), id);
      await text(page, "1 thing won't work offline yet");
      ok("a route without a map is said, not hidden", (await packOf(page, id)).readiness !== "ready");
      await shot(page, "pack-attention");
      await page.click("add the Innsbruck");
      await text(page, "ready offline");
      const ready = await settled(page, id);
      ok("the offered step makes it ready, from the map's real tiles", ready.readiness === "ready" && ready.routes[0].covered === 1);

      const saved = ready.resources.find((r) => r.title.startsWith("Falkenh"));
      await go(page, `fjord://offline/${saved.id}`);
      await text(page, "Dinner is served");
      const read = await page.text();
      ok("the reading view has the article and not the rest", /Getting there/.test(read) && /proper shoes/.test(read) && !/cookies|ten huts|imprint/.test(read));
      ok("with its picture, out of the saved file", await until("the picture", () => page.run(() => [...document.querySelectorAll("article img")].some((i) => i.naturalWidth === 320))));
      ok("nothing from the page runs there", await page.run(() => !document.body.dataset.ran));
      const before = await page.run(() => getComputedStyle(document.querySelector("article")).fontSize);
      await page.click("larger text");
      await until("larger text", async () => (await page.run(() => getComputedStyle(document.querySelector("article")).fontSize)) !== before);
      await page.run(() => {
        const p = [...document.querySelectorAll("article p")].find((x) => x.innerText.startsWith("Dinner"));
        const range = document.createRange();
        range.selectNodeContents(p);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
        document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      });
      await text(page, "keep passage");
      await shot(page, "reader-marked");
      await page.click("keep passage");
      await text(page, "passage kept");
      await page.fill("add to a trip pack", id);
      await text(page, "kept in Falkenh");
      await until("the mark", () => page.run(() => document.querySelector("mark")?.innerText.startsWith("Dinner")));
      const note = (await packOf(page, id)).resources.find((r) => r.kind === "note");
      ok("a marked passage is a note in the pack, with its source", note?.body.includes("Dinner is served") && note.sourceUrl === saved.sourceUrl && note.meta.fromItem === saved.id);
      await shot(page, "reader");
      await page.run((i) => window.electron.packs.setChecklist(i, [{ text: "water", done: true }, { text: "book the hut", done: false }]), id);
      await page.run((i) => window.electron.packs.update(i, { notes: "train at 7:12, meet at the bus stop" }), id);
      await app.dialogs(shared, null);
      ok("the pack is shared as a file", (await page.run((i) => window.electron.packs.exportFile(i), id)).ok);
      // leave just the pack open, as after a day of browsing
      for (const t of await tabsOf(win)) if (/^(http|file)/.test(t.url)) await win.run((x) => window.electron.tabs.close(x), t.id);
      await go(page, `fjord://packs/${id}`);
      await text(page, "ready offline");
      await sleep(700);
    } finally {
      ok("the app quits by itself", await app.quit());
    }

    // ---------- the next day, no network ----------
    // the website is still up, so only the missing connection can keep the app from it
    app = await launch(exe, { profile, ...NO_CONNECTION });
    try {
      await app.network(false);
      const page = await app.open("fjord://packs");
      const win = await app.window();
      inFront(page, win);
      await go(page, `fjord://packs/${id}`);
      await text(page, "ready offline");
      const reached = await app.main.run((u) => process.mainModule.require("electron").session.fromPartition("persist:bluewaters").fetch(u).then((r) => r.status, () => 0), `${site.url}/hut`);
      ok("there really is no connection, not even to a website that's up", reached === 0 && (await fetch(`${site.url}/hut`)).ok && (await page.run(() => window.electron.page.info())).online === false);
      const pack = await settled(page, id);
      ok("after a restart everything is still there", pack.readiness === "ready" && pack.items.length === 8 && pack.checklist.length === 2 && /7:12/.test(pack.notes), `${pack.items.length} things, ${pack.readiness}`);
      await shot(page, "pack-ready");
      await shot(page, "pack-ready-small", 760, 390);
      await page.click("open trip");
      await text(page, "with your saved copies");
      const open = await tabsOf(win);
      ok("open trip opens the saved copies and the map", open.filter((t) => t.url.startsWith("file:")).length === 5 && open.some((t) => t.url.startsWith("fjord://maps")), open.map((t) => t.url.slice(0, 24)));
      await page.click("open trip");
      await text(page, "already open");
      ok("a second time opens nothing twice", (await tabsOf(win)).length === open.length);
      const hut = open.find((t) => t.url.startsWith("file:") && t.title.startsWith("Falkenh"));
      await win.run((t) => window.electron.tabs.activate(t), hut.id);
      const copy = await app.tab((t) => t.url.startsWith("file:") && t.url.endsWith(".mhtml"));
      ok("a saved website opens without network", /Dinner is served/.test(await until("its text", () => copy.text())));
      await until("the offline bar", async () => /offline copy, saved/.test(await win.text()));
      await shot(win, "window-offline");
      await go(page, `fjord://maps?pack=${id}`);
      await until("the map", () => page.run(() => Boolean(document.querySelector("canvas"))));
      const [mapItem] = (await libraryOf(page)).filter((i) => i.kind === "map");
      ok("the map can be read without network", (await page.run((i) => window.electron.maps.read(i, 0, 127).then((b) => String.fromCharCode(...b.slice(0, 7))), mapItem.id)) === "PMTiles");
      if (shots) {
        await page.front(); // a map in the background doesn't draw, so it doesn't finish loading
        await page.size(1280, 720);
        await sleep(2500);
      }
      await shot(page, "map-offline");
      await go(page, "fjord://search?q=dinner");
      await text(page, "available offline");
      ok("the words inside saved pages are found", /Falkenhütte/.test(await page.text()));
      const refused = await page.run((i) => window.electron.library.refresh(i), pack.resources.find((r) => r.kind === "page").id);
      ok("saving again without a connection says so and keeps the copy", !refused.ok && /offline/.test(refused.error) && (await packOf(page, id)).readiness === "ready");
      await page.front(); // the next start wakes only the tab that was in view
      await sleep(600);
    } finally {
      await app.quit();
    }

    // ---------- with a connection, but the website is gone ----------
    await site.close();
    app = await launch(exe, { profile });
    try {
      const page = await app.open("fjord://");
      const win = await app.window();
      const back = await tabsOf(win);
      ok("the trip's tabs come back after a restart", back.filter((t) => t.url.startsWith("file:")).length === 5, `${back.length} tabs`);
      for (const t of back) if (t.url.startsWith("file:")) await win.run((x) => window.electron.tabs.close(x), t.id);
      await go(page, `fjord://packs/${id}`);
      await text(page, "ready offline");
      await page.click("open trip");
      const live = await until("live tabs", async () => { const l = (await tabsOf(win)).filter((t) => t.url.startsWith("http")); return l.length === 3 && l; });
      ok("with a connection the websites open, the pdfs stay copies", true);
      await win.run((t) => window.electron.tabs.activate(t), live[0].id);
      await until("the saved copy", async () => (await tabsOf(win)).find((t) => t.id === live[0].id).url.startsWith("file:"));
      ok("a trip's website that can't be reached turns into its saved copy", true);
      await browse(win, `${site.url}/hut`).catch(() => {});
      await until("the error page", async () => /open your saved copy/.test(await win.text()));
      ok("any other tab offers the saved copy", true);
      await shot(win, "window-error");
    } finally {
      await app.quit();
    }

    // ---------- someone else opens the shared pack ----------
    app = await launch(exe, { profile: newProfile(path.join(root, "trip-b"), { environment: "white-highlands", mode: "normal" }), ...NO_CONNECTION });
    try {
      await app.network(false);
      const page = await app.open("fjord://packs");
      await app.dialogs(null, shared);
      const opened = await page.run(() => window.electron.packs.importFile());
      const pack = opened.ok && (await settled(page, opened.pack.id));
      const note = pack.resources.find((r) => r.kind === "note");
      const from = pack.resources.find((r) => r.id === note.meta?.fromItem);
      ok("a shared pack is ready in a fresh white highlands", opened.ok && opened.skipped === 0 && pack.readiness === "ready" && pack.items.length === 8);
      ok("the passage still knows its page", from?.title.startsWith("Falkenh") && note.sourceUrl === from.sourceUrl && /Dinner/.test(note.meta.quote));
      await go(page, `fjord://packs/${pack.id}`);
      await text(page, "ready offline");
      await shot(page, "pack-whitehighlands");
    } finally {
      await app.quit();
    }
  },

  async capture() {
    const ok = check("capture");
    const site = await startSite();
    const profile = newProfile(path.join(root, "capture"), { mode: "normal", environment: "white-highlands" });
    // tabs from yesterday: they're asleep until someone looks at them
    fs.mkdirSync(path.join(profile, "whitehighlands"));
    const urls = ["/slow1", "/slow2", "/slow3", "/slow4", "/nowhere"].map((p) => site.url + p);
    fs.writeFileSync(path.join(profile, "whitehighlands", "tabs.json"), JSON.stringify({ tabs: [{ url: "fjord://packs/?save=tabs", title: "" }, ...urls.map((url) => ({ url, title: url }))], active: 0 }));
    const app = await launch(exe, { profile });
    try {
      const page = await app.open("fjord://packs");
      const win = await app.window();
      await browse(win, `${site.url}/bus`, true);
      await win.run((t) => window.electron.tabs.activate(t), (await tabsOf(win))[0].id);
      const listed = await page.run(() => window.electron.capture.tabs());
      ok("private tabs aren't listed", listed.tabs.length === 5 && !listed.tabs.some((t) => t.url.endsWith("/bus")));
      const secret = (await tabsOf(win)).find((t) => t.private);
      const id = await page.run(() => window.electron.packs.create({ name: "Stop and go" }).then((p) => p.id));
      const forced = await page.run((p, t) => window.electron.capture.start(p, [t]), id, secret.id);
      ok("nor saved when a page asks for one by its id", !forced.ok);

      await page.run(async (p) => window.electron.capture.start(p, (await window.electron.capture.tabs()).tabs.map((t) => t.id)), id);
      await until("the first page", async () => (await job(page)).pages[0].state === "saved", 30_000);
      const busy = await page.run((p, t) => window.electron.capture.start(p, [t]), id, listed.tabs[0].id);
      ok("one job at a time", !busy.ok, busy.error);
      await until("the second page on its way", async () => (await job(page)).pages[1].state === "saving");
      await page.run(() => window.electron.capture.cancel());
      const stopped = await jobEnd(page);
      ok("stopping keeps what was saved", stopped.state === "cancelled" && stopped.pages[0].state === "saved" && stopped.pages.slice(1).every((p) => p.state === "cancelled") && (await packOf(page, id)).items.length === 1, stopped.pages.map((p) => p.state));
      ok("no half pages stay behind", fs.readdirSync(path.join(profile, "library")).filter((f) => /saving|part/.test(f)).length === 0);
      ok("tabs that are asleep stay asleep", (await tabsOf(win)).filter((t) => t.url.includes("/slow") && t.loading).length === 0);
      await page.run(() => window.electron.capture.retry());
      const done = await jobEnd(page);
      ok("going on saves the rest", done.pages.filter((p) => p.state === "saved").length === 4 && done.pages[4].state === "failed" && /404/.test(done.pages[4].error), done.pages.map((p) => p.state));

      await win.run((t) => window.electron.tabs.activate(t), secret.id);
      const refused = await win.run(() => window.electron.tabs.saveOffline(null));
      ok("a private page is never saved, not even on purpose", !refused.ok, refused.error);
      ok("and its button is off", await win.run(() => document.querySelector('[aria-label="save offline"]').disabled));
      await win.run(() => window.electron.app.set({ mode: "military" }));
      const hidden = await app.open("fjord://home");
      const none = await hidden.run(() => window.electron.capture.tabs());
      const refusedStart = await hidden.run((p) => window.electron.capture.start(p, ["x"]).then(() => "started", () => "refused"), id);
      ok("private mode lists and saves nothing", none.private && none.tabs.length === 0 && refusedStart === "refused" && !/sample trip|Stop and go/.test(await hidden.text()));
      const files = JSON.stringify([...fs.readdirSync(profile, { recursive: true })].filter((f) => /\.json$/.test(f)).map((f) => fs.readFileSync(path.join(profile, f), "utf8")));
      ok("nothing on disk mentions the private page", !files.includes("/bus"));
      await win.run(() => window.electron.app.set({ mode: "normal", environment: "blue-waters" }));
      const other = await app.open("fjord://home");
      ok("the other environment has none of these tabs", (await other.run(() => window.electron.capture.tabs())).tabs.length === 0);
    } finally {
      await app.quit();
      await site.close();
    }
  },

  async repair() {
    const ok = check("repair");
    const site = await startSite();
    const profile = newProfile(path.join(root, "repair"), { mode: "normal" });
    const app = await launch(exe, { profile });
    try {
      const page = await app.open("fjord://home");
      const win = await app.window();
      inFront(page, win);
      for (const p of ["/hut", "/bus", "/guide.pdf", "/tiles"]) await browse(win, site.url + p);
      const id = await page.run(() => window.electron.packs.create({ name: "Checks" }).then((p) => p.id));
      await page.run(async (p) => window.electron.capture.start(p, (await window.electron.capture.tabs()).tabs.map((t) => t.id)), id);
      ok("four pages are saved", (await jobEnd(page)).pages.every((p) => p.state === "saved"));
      await until("the pdf's text", async () => (await libraryOf(page)).find((i) => i.kind === "pdf").meta.text === "indexed");
      const items = (await packOf(page, id)).resources;
      const fileOf = (name) => { const i = items.find((x) => x.sourceUrl.endsWith(name)); return path.join(profile, "library", i.file); };
      const row = async (name) => { const p = await packOf(page, id); return p.review.find((r) => r.itemId === items.find((x) => x.sourceUrl.endsWith(name)).id); };
      ok("whole files are ready", (await packOf(page, id)).readiness === "ready");

      const hut = fs.readFileSync(fileOf("/hut"));
      fs.writeFileSync(fileOf("/hut"), hut.subarray(0, hut.length - 900));
      ok("a cut-off page is found, although the file is there", (await row("/hut")).state === "attention" && (await packOf(page, id)).readiness === "partial", (await row("/hut")).text);
      fs.writeFileSync(fileOf("/guide.pdf"), Buffer.alloc(fs.statSync(fileOf("/guide.pdf")).size, 65));
      ok("a damaged pdf of the right size is found", (await row("/guide.pdf")).state === "attention", (await row("/guide.pdf")).text);
      fs.rmSync(fileOf("/bus"));
      ok("a missing file is found", (await row("/bus")).state === "attention", (await row("/bus")).text);
      await go(page, `fjord://packs/${id}`);
      await text(page, "3 things won't work offline yet");
      await shot(page, "pack-repair");
      for (let left = 3; left > 0; left--) {
        await page.click("download it again");
        // on the screen too, or the next click would meet the button of the file that was just fixed
        const say = left === 1 ? "ready offline" : `${left - 1} thing${left === 2 ? "" : "s"} won't work offline yet`;
        await until("one fewer", async () => (await packOf(page, id)).review.filter((r) => r.state === "attention").length === left - 1 && (await page.text()).includes(say), 30_000).catch(async (error) => {
          throw new Error(`${error.message}: ${(await page.text()).slice(0, 400)}`);
        });
      }
      await text(page, "ready offline");
      const after = await packOf(page, id);
      ok("each offered step repairs its file, under the same id", after.readiness === "ready" && after.items.length === 4 && JSON.stringify(after.items) === JSON.stringify(items.map((i) => i.id)));

      const tiles = items.find((i) => i.sourceUrl.endsWith("/tiles"));
      await go(page, `fjord://offline/${tiles.id}`);
      await text(page, "doesn't read as an article");
      ok("a page without an article says so and leads to the saved page", /open the saved page/.test(await page.text()));

      // an old copy: works, and is pointed out
      const index = path.join(profile, "library", "index.json");
      ok("review and list agree on names", after.review.length === 4 && fs.existsSync(index));
      const bus = (await tabsOf(win)).find((t) => t.url.endsWith("/bus"));
      ok("a tab shows that its page is saved", Boolean(bus.saved));
      await page.run((i) => window.electron.library.remove(i), bus.saved);
      ok("deleting it from the library takes it out of the pack and the toolbar", (await packOf(page, id)).items.length === 3 && !(await tabsOf(win)).find((t) => t.url.endsWith("/bus")).saved);
    } finally {
      await app.quit();
      await site.close();
    }
  },

  async sample() {
    const ok = check("sample");
    const profile = path.join(root, "sample");
    fs.mkdirSync(profile);
    // a computer without chrome: the import question isn't asked
    const env = { LOCALAPPDATA: path.join(root, "no-chrome") };
    let app = await launch(exe, { profile, env });
    let id;
    try {
      const win = await app.window();
      const started = Date.now();
      await win.click("begin your journey here");
      await win.click("skip");
      await win.click("White Highlands");
      const page = await app.open("fjord://home");
      await text(page, "try a sample trip");
      await shot(page, "home-whitehighlands");
      await page.click("try a sample trip");
      await text(page, "a sample to try things out");
      await text(page, "ready offline");
      ok("from the first screen to a working trip", true, `${((Date.now() - started) / 1000).toFixed(1)} s`);
      id = (await page.run(() => window.electron.packs.list()))[0].id;
      const pack = await settled(page, id);
      ok("map, route, page and note, all usable", pack.sample && pack.readiness === "ready" && pack.items.length === 4);
      await shot(page, "sample-whitehighlands");
      const pageItem = pack.resources.find((r) => r.kind === "page");
      await go(page, `fjord://offline/${pageItem.id}`);
      await text(page, "Turning around");
      ok("the sample page reads well", /sample page that comes with/.test(await page.text()));
      await page.run(() => window.electron.packs.createSample());
      ok("the sample is there once", (await page.run(() => window.electron.packs.list())).length === 1 && (await libraryOf(page)).length === 4);
      await go(page, `fjord://packs/${id}`);
      await text(page, "ready offline");

      // everything on the page can be reached and seen with the keyboard
      const seen = await page.run(() => {
        const list = [...document.querySelectorAll("button, input, textarea, select, a[href]")].filter((e) => !e.disabled && e.offsetParent);
        return { nameless: list.filter((e) => !(e.innerText?.trim() || e.getAttribute("aria-label") || e.labels?.[0]?.innerText)).length, count: list.length };
      });
      ok("every control has a name", seen.nameless === 0 && seen.count > 12, seen);
      await page.run(() => document.querySelector('[aria-label="more"]').focus());
      await page.key("Enter", { vk: 13 });
      await page.run(() => document.querySelector('[aria-label="more"]').click());
      await until("the menu", () => page.run(() => document.activeElement?.getAttribute("role") === "menuitem"));
      await page.key("ArrowDown", { vk: 40 });
      await page.key("ArrowDown", { vk: 40 });
      ok("the menu works with arrows", (await page.run(() => document.activeElement.innerText)).includes("delete the sample"));
      await page.key("Escape", { vk: 27 });
      ok("escape closes it and goes back to its button", await page.run(() => !document.querySelector('[role="menu"]') && document.activeElement.getAttribute("aria-label") === "more"));

      await page.run((i) => window.electron.packs.removeSample(i), id);
      const left = await libraryOf(page);
      ok("deleting the sample leaves only the real map", (await page.run(() => window.electron.packs.list())).length === 0 && left.length === 1 && left[0].kind === "map");
      // small window, every page: nothing wider than the window
      const wide = [];
      for (const url of ["fjord://home", "fjord://packs", "fjord://packs?save=tabs", "fjord://offline", "fjord://history", "fjord://bookmarks", "fjord://downloads", "fjord://about"]) {
        await go(page, url);
        await until(url, () => page.run((u) => location.href.replace("/?", "?").replace(/\/$/, "") === u && document.readyState === "complete" && document.body.innerText.trim().length > 0, url));
        await sleep(350);
        await page.size(760, 390);
        await sleep(120);
        if (await page.run(() => document.documentElement.scrollWidth > innerWidth + 1)) wide.push(url);
      }
      ok("nothing is cut off sideways in the smallest window", wide.length === 0, wide.join(", "));
    } finally {
      ok("the app quits by itself", await app.quit());
    }
  },

  async data() {
    const ok = check("data");
    const local = path.join(root, "chrome");
    const chrome = path.join(local, "Google", "Chrome", "User Data", "Default");
    fs.mkdirSync(chrome, { recursive: true });
    fs.writeFileSync(path.join(chrome, "Bookmarks"), JSON.stringify({ roots: { bookmark_bar: { type: "folder", name: "bar", children: [{ type: "url", name: "Avalanche report", url: "https://avalanche.example/", date_added: "13300000000000000" }] } } }));
    const db = new DatabaseSync(path.join(chrome, "History"));
    db.exec("CREATE TABLE urls (id INTEGER PRIMARY KEY, url TEXT, title TEXT, visit_count INTEGER, typed_count INTEGER, last_visit_time INTEGER, hidden INTEGER DEFAULT 0)");
    db.prepare("INSERT INTO urls (url, title, visit_count, typed_count, last_visit_time) VALUES (?, ?, 1, 0, ?)").run("https://trains.example/plan", "Night train plan", (Date.now() + 11_644_473_600_000) * 1000);
    db.close();
    fs.writeFileSync(path.join(chrome, "Login Data"), "never read");
    const profile = newProfile(path.join(root, "data"), { mode: "normal" });
    let app = await launch(exe, { profile, env: { LOCALAPPDATA: local } });
    const file = path.join(root, "all.fjordbackup");
    try {
      const page = await app.open("fjord://home");
      const profiles = await page.run(() => window.electron.chrome.profiles());
      const result = await page.run((p) => window.electron.chrome.importData({ profile: p, environment: "blue-waters", bookmarks: true, history: true }), profiles[0]?.id);
      ok("bookmarks and history come over from chrome", result.ok && result.bookmarks === 1 && result.history === 1, result);
      const found = await page.run(() => window.electron.localSearch("train"));
      ok("and are found right away", found.results.some((r) => r.title === "Night train plan"));
      const pack = await page.run(() => window.electron.packs.createSample());
      const quote = "Decide at breakfast when you will turn around";
      const note = await page.run((i, q) => window.electron.library.highlight(i, q), pack.resources.find((r) => r.kind === "page").id, quote);
      await page.run((p, n) => window.electron.packs.addItems(p, [n]), pack.id, note.id);
      ok("the same passage is kept once", (await page.run((i, q) => window.electron.library.highlight(i, q), pack.resources.find((r) => r.kind === "page").id, quote)).id === note.id);
      await app.dialogs(file, null);
      ok("a backup is written", (await page.run(() => window.electron.backup.create())).ok);
      await page.run((p) => window.electron.packs.removeSample(p), pack.id);
      await page.run((n) => window.electron.library.remove(n), note.id);
      ok("then everything is deleted", (await page.run(() => window.electron.packs.list())).length === 0);
      await app.dialogs(null, file);
      const picked = await page.run(() => window.electron.backup.choose());
      // the app starts itself again after a restore; here that's done by hand
      await app.main.run(() => { process.mainModule.require("electron").app.relaunch = () => {}; });
      const restored = await page.run((t) => window.electron.backup.restore(t), picked.token);
      ok("the backup is restored", restored.ok, restored.error ?? "");
      await sleep(900);
    } finally {
      await app.quit();
    }
    app = await launch(exe, { profile, env: { LOCALAPPDATA: local } });
    try {
      const page = await app.open("fjord://home");
      const [pack] = await page.run(() => window.electron.packs.list());
      const now = await settled(page, pack.id);
      ok("packs, passages and maps are back and ready", now.items.length === 5 && now.readiness === "ready" && now.resources.some((r) => /Decide at breakfast/.test(r.meta?.quote ?? "")));
      ok("so are the bookmarks", (await page.run(() => window.electron.bookmarks.get())).some((b) => b.title === "Avalanche report"));
      const hits = await until("the index", async () => { const r = await page.run(() => window.electron.localSearch("breakfast")); return r.results.length >= 2 && r; });
      ok("search finds the passage and its page", hits.results.some((r) => r.type === "note") && hits.results.some((r) => r.type === "page"));
    } finally {
      await app.quit();
    }
  },
};

const names = chosen.length ? chosen : Object.keys(scenarios);
await Promise.all(names.map((name) => scenarios[name]().catch((error) => check(name)("ran to the end", false, error.stack.split("\n").slice(0, 4).join(" | ")))));
fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
