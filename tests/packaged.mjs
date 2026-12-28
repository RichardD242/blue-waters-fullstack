// Fjord Atlas in a real, packaged Fjord Ranger: node tests/packaged.mjs <Fjord Ranger.exe> [scenario …]
//   layout     the save button is in view at every window size, the preview uses the maps already here
//   reuse      a map made online, used again in another pack after a restart with no connection and no extractor
//   transfer   a map cut offline, shared as a .fjordpack and opened in a fresh profile
//   failures   missing, altered and blocked extractor, a lost connection, cancelling. nothing is left behind
// Each scenario has its own temporary profile, so they can run side by side. "reuse" and "failures"
// need an internet connection (a few megabytes from the map source).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { launch, newProfile, sleep, until } from "./drive.mjs";

const exe = path.resolve(process.argv[2] ?? "release/win-unpacked/Fjord Ranger.exe");
const chosen = process.argv.slice(3);
const shots = process.env.SHOTS && path.resolve(process.env.SHOTS);
const root = fs.mkdtempSync(path.join(os.tmpdir(), "fjord-test-"));
const resources = path.join(path.dirname(exe), "resources", "atlas");
// chromium and the extractor both get a proxy nobody listens on: no connection for either
const OFFLINE = { args: ["--proxy-server=127.0.0.1:1"], env: { HTTPS_PROXY: "http://127.0.0.1:1" } };

let failed = 0;
const check = (scenario) => (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${scenario}: ${name}${detail !== "" ? ` (${detail})` : ""}`);
};

const atlasReady = (page) => until("atlas", async () => /find a place|Fjord Atlas/.test(await page.text()) && (await page.run(() => Boolean(document.querySelector("canvas")))));
const button = (page, label) =>
  page.run((l) => {
    const b = [...document.querySelectorAll("button")].find((x) => x.innerText.trim() === l);
    if (!b) return null;
    const r = b.getBoundingClientRect();
    const panel = document.querySelector("aside").getBoundingClientRect();
    return { inView: r.height > 0 && r.top >= panel.top && r.bottom <= panel.bottom && r.bottom <= innerHeight, enabled: !b.disabled };
  }, label);
async function choose(page, place) {
  await page.fill("find a place", place);
  await until(place, () => page.run((p) => {
    const b = [...document.querySelectorAll('[role="list"] button')].find((x) => x.innerText.startsWith(p));
    b?.click();
    return Boolean(b);
  }, place));
}
const job = (page) => page.run(() => window.electron.atlas.status().then((s) => s.job));
const maps = (page) => page.run(() => window.electron.library.list().then((l) => l.filter((i) => i.kind === "map").map((i) => ({ id: i.id, size: i.size, available: i.available, atlas: i.meta.atlas, dataDate: i.meta.dataDate }))));
const pack = (page, id) => page.run((i) => window.electron.packs.get(i).then((p) => p && { items: p.items, readiness: p.readiness }), id);
const leftovers = (profile) => (fs.existsSync(path.join(profile, "atlas-work")) ? fs.readdirSync(path.join(profile, "atlas-work")) : []);

/** a copy of the app's atlas folder, to damage */
function atlasCopy(name) {
  const dir = path.join(root, name);
  fs.cpSync(resources, dir, { recursive: true });
  return { dir, program: path.join(dir, "bin", "pmtiles.exe") };
}

const scenarios = {
  async layout() {
    const ok = check("layout");
    const app = await launch(exe, { profile: newProfile(path.join(root, "layout")), ...OFFLINE });
    try {
      const page = await app.open("fjord://atlas");
      await atlasReady(page);
      await page.run(() => window.electron.maps.install("innsbruck"));
      // 760 × 480 is the smallest window; the tab bar and toolbar take about 90 of it
      for (const [width, height] of [[760, 390], [1000, 560], [1280, 720]]) {
        await page.size(width, height);
        const before = await until("the save button", () => button(page, "Save area offline"));
        ok(`${width}x${height}, no area: save is in view and off`, before.inView && !before.enabled);
        await choose(page, "Innsbruck");
        const ready = await until("a size", async () => { const b = await button(page, "Save area offline"); return b?.enabled && b; });
        ok(`${width}x${height}, area chosen: save is in view and on`, ready.inView);
        const note = await until("the preview note", async () => (await page.text()).match(/drawn from .*/)?.[0]);
        ok(`${width}x${height}: detail comes from the library map`, /Innsbruck/.test(note), note);
        if (shots) {
          await sleep(1200);
          await page.shot(path.join(shots, `atlas-${width}.png`));
        }
        await page.click("Save area offline");
        const confirm = await until("the question", () => button(page, "Save"));
        ok(`${width}x${height}: the last step is in view`, confirm.inView && confirm.enabled);
        await page.click("back");
        await page.click("clear");
      }
      await choose(page, "Bergen");
      await until("the overview note", async () => (await page.text()).includes("rough overview. the saved map"));
      ok("without a map here, the page says the overview is rough", true);
      if (shots) {
        await sleep(900);
        await page.shot(path.join(shots, "atlas-rough.png"));
      }
    } catch (error) {
      if (shots) await (await app.open("fjord://atlas")).shot(path.join(shots, "atlas-failed.png")).catch(() => {});
      throw error;
    } finally {
      ok("the app quits by itself", await app.quit());
    }
  },

  async reuse() {
    const ok = check("reuse");
    const profile = newProfile(path.join(root, "reuse"));
    let app = await launch(exe, { profile });
    let first, second, map;
    try {
      const page = await app.open("fjord://atlas");
      [first, second] = await page.run(async () => [(await window.electron.packs.create({ name: "First trip" })).id, (await window.electron.packs.create({ name: "Second trip" })).id]);
      await page.run((id) => void (window.location.href = `fjord://atlas?pack=${id}`), first);
      await until("the pack", async () => (await page.text()).includes("First trip"));
      await atlasReady(page);
      await choose(page, "Innsbruck");
      await until("a size", async () => (await button(page, "Save area offline"))?.enabled, 60_000);
      await page.click("Save area offline");
      await until("the question", () => button(page, "Save"));
      await page.run(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Save").click());
      const done = await until("the map", async () => { const j = await job(page); return ["saved", "failed"].includes(j?.state) && j; }, 90_000);
      [map] = await maps(page);
      ok("made online and checked", done.state === "saved", done.error || `${done.result.size} bytes, data of ${done.result.dataDate}`);
      ok("its data date is the file's own", /^\d{4}-\d\d-\d\d$/.test(map.dataDate) && map.atlas.dataDate === map.dataDate);
      ok("in the pack it was made for", (await pack(page, first)).items.includes(map.id));
      ok("nothing left in the work folder", leftovers(profile).length === 0);
    } finally {
      await app.quit();
    }

    // a restart without a connection, and with the extractor gone
    const { dir, program } = atlasCopy("reuse-atlas");
    fs.rmSync(program);
    app = await launch(exe, { profile, args: OFFLINE.args, env: { ...OFFLINE.env, FJORD_ATLAS_DIR: dir } });
    try {
      const page = await app.open(`fjord://atlas?pack=${second}`);
      await atlasReady(page);
      ok("after a restart the first pack still has the map", (await pack(page, first)).items.includes(map.id));
      const opened = await page.run((id) => window.electron.maps.read(id, 0, 127).then((b) => String.fromCharCode(...b.slice(0, 7))), map.id);
      ok("the map opens with no connection", opened === "PMTiles");
      const online = await page.run(() => window.electron.atlas.connection());
      ok("there really is no connection", !online.ok, online.error);
      await choose(page, "Innsbruck");
      const add = await until("the offer", () => button(page, "Add to Second trip"));
      ok("offers the saved map for this pack", add.inView && add.enabled);
      if (shots) {
        await sleep(1200);
        await page.shot(path.join(shots, "atlas-reuse.png"));
      }
      await page.click("Add to Second trip");
      await until("the pack has it", () => button(page, "Open Second trip"));
      ok("the same file is in both packs", (await pack(page, second)).items.includes(map.id) && (await pack(page, first)).items.includes(map.id));
      ok("no second copy", (await maps(page)).length === 1);
      const again = await page.run((b) => window.electron.atlas.start({ bbox: b, detail: "standard", sourceId: "protomaps-osm", name: "again" }), map.atlas.bbox);
      ok("the app itself refuses a duplicate", !again.ok && again.existing?.id === map.id);

      await page.run((p, i) => window.electron.packs.removeItem(p, i), second, map.id);
      await until("the offer again", () => button(page, "Add to Second trip"));
      ok("taken out of the pack: offered again, file kept", (await maps(page)).length === 1);
      await page.click("Add to Second trip");
      await until("the pack has it", () => button(page, "Open Second trip"));
      ok("added once, not twice", (await pack(page, second)).items.filter((i) => i === map.id).length === 1);

      await page.run((i) => window.electron.library.remove(i), map.id);
      await until("the normal action", () => button(page, "Save area offline"));
      const [a, b] = [await pack(page, first), await pack(page, second)];
      ok("deleted from the library: gone from both packs, no longer offered", !a.items.includes(map.id) && !b.items.includes(map.id));
      ok("says why no new map can be made", /pmtiles\.exe\) is missing/.test(await page.text()));
    } finally {
      await app.quit();
    }
    app = await launch(exe, { profile, ...OFFLINE });
    try {
      const page = await app.open("fjord://atlas");
      ok("still gone after another restart", (await maps(page)).length === 0 && (await pack(page, second)).items.length === 0);
    } finally {
      await app.quit();
    }
  },

  async transfer() {
    const ok = check("transfer");
    const file = path.join(root, "trip.fjordpack");
    let app = await launch(exe, { profile: newProfile(path.join(root, "transfer-a")), ...OFFLINE });
    let size;
    try {
      const page = await app.open("fjord://atlas");
      const { item } = await page.run(() => window.electron.maps.install("innsbruck"));
      const id = await page.run(() => window.electron.packs.create({ name: "Nordkette" }).then((p) => p.id));
      const started = await page.run((s, p) => window.electron.atlas.start({ bbox: [11.38, 47.255, 11.42, 47.285], detail: "standard", sourceId: s, name: "Nordkette map", packId: p }), `library-${item.id}`, id);
      const done = started.ok && (await until("the map", async () => { const j = await job(page); return ["saved", "failed"].includes(j?.state) && j; }, 60_000));
      ok("cut from a library map with no connection", done?.state === "saved", done?.error || started.error || `${done.result.size} bytes`);
      size = done.result.size;
      await app.dialogs(file, null);
      const shared = await page.run((p) => window.electron.packs.exportFile(p), id);
      ok("shared as one file", shared?.ok && fs.statSync(file).size === shared.size, `${shared?.size} bytes`);
    } finally {
      await app.quit();
    }
    const profile = newProfile(path.join(root, "transfer-b"), { environment: "white-highlands" });
    app = await launch(exe, { profile, ...OFFLINE });
    try {
      const page = await app.open("fjord://atlas");
      await app.dialogs(null, file);
      const opened = await page.run(() => window.electron.packs.importFile().then((r) => ({ ok: r.ok, id: r.pack?.id, skipped: r.skipped })));
      const [map] = await maps(page);
      ok("opened in a fresh profile", opened.ok && opened.skipped === 0 && map?.size === size && map.available);
      ok("keeps where it came from", map.atlas?.fromPack === true && map.atlas.dataDate === "2026-12-24");
      const same = await page.run((b) => window.electron.atlas.existing({ bbox: b, detail: "standard" }), map.atlas.bbox);
      ok("the received map counts as already here", same?.id === map.id);
      const damaged = path.join(root, "damaged.fjordpack");
      fs.writeFileSync(damaged, fs.readFileSync(file).subarray(0, 200_000));
      await app.dialogs(null, damaged);
      const refused = await page.run(() => window.electron.packs.importFile());
      ok("a cut-off pack file is refused", refused.ok === false && (await maps(page)).length === 1, refused.error);
    } finally {
      await app.quit();
    }
  },

  async failures() {
    const ok = check("failures");
    const bbox = [16.36, 48.2, 16.38, 48.215];
    const ask = (page) => page.run((b) => window.electron.atlas.estimate({ bbox: b, detail: "standard", sourceId: "protomaps-osm" }), bbox);
    const make = (page) => page.run((b) => window.electron.atlas.start({ bbox: b, detail: "standard", sourceId: "protomaps-osm", name: "Vienna" }), bbox);
    const end = (page) => until("the end", async () => { const j = await job(page); return ["saved", "failed", "cancelled"].includes(j?.state) && j; }, 60_000);

    const broken = atlasCopy("broken");
    // a proxy only the extractor uses. it can hold the connection up, or cut it after some of the map
    let left = Infinity;
    const sockets = new Set();
    const proxy = http.createServer().on("connect", (request, client) => {
      const [host, port] = request.url.split(":");
      const server = net.connect(Number(port), host, () => client.write("HTTP/1.1 200 OK\r\n\r\n"));
      const close = () => { client.destroy(); server.destroy(); };
      for (const s of [client, server]) sockets.add(s.on("error", close).on("close", close));
      client.pipe(server);
      server.on("data", (data) => {
        left -= data.length;
        if (left <= 0) return close();
        client.write(data);
      });
    });
    await new Promise((resolve) => proxy.listen(0, "127.0.0.1", resolve));

    const profile = newProfile(path.join(root, "failures"));
    const app = await launch(exe, { profile, env: { FJORD_ATLAS_DIR: broken.dir, HTTPS_PROXY: `http://127.0.0.1:${proxy.address().port}` } });
    try {
      const page = await app.open("fjord://atlas");
      await atlasReady(page);
      const size = await ask(page);
      ok("the online source works to begin with", size.ok, size.error ?? `${size.bytes} bytes`);

      left = 700_000;
      ok("a map is started", (await make(page)).ok);
      const lost = await end(page);
      ok("a lost connection says so", lost.state === "failed" && /connection to the map source was lost/.test(lost.error), lost.error);
      ok("and leaves nothing behind", (await maps(page)).length === 0 && leftovers(profile).length === 0);
      left = Infinity;

      await page.run(() => window.electron.atlas.dismiss());
      ok("another is started", (await make(page)).ok);
      await until("downloading", async () => (await job(page))?.state === "downloading");
      const cancelled = await page.run(() => window.electron.atlas.cancel());
      ok("cancelling works", cancelled && (await end(page)).state === "cancelled");
      await until("a clean work folder", () => leftovers(profile).length === 0, 10_000);
      const running = execFileSync("powershell", ["-NoProfile", "-Command", "Get-CimInstance Win32_Process -Filter \"Name='pmtiles.exe'\" | ForEach-Object { $_.CommandLine }"], { encoding: "utf8" });
      ok("and leaves nothing behind", (await maps(page)).length === 0 && !running.includes(broken.program));
      await page.run(() => window.electron.atlas.dismiss());

      // execution denied by Windows itself. the way smart app control refuses looks the same to the app
      const user = os.userInfo().username;
      execFileSync("icacls", [broken.program, "/deny", `${user}:(X)`], { stdio: "ignore" });
      const blocked = await ask(page);
      ok("a blocked extractor is explained", !blocked.ok && /Windows didn't let the map maker/.test(blocked.error), blocked.error);
      await make(page);
      const stopped = await end(page);
      ok("also when it's blocked in the middle", stopped.state === "failed" && /Windows didn't let/.test(stopped.error) && leftovers(profile).length === 0);
      execFileSync("icacls", [broken.program, "/remove:d", user], { stdio: "ignore" });
      ok("works again once it's allowed", (await ask(page)).ok);

      fs.appendFileSync(broken.program, "x");
      const altered = await ask(page);
      ok("an altered extractor never runs", !altered.ok && /isn't the one/.test(altered.error), altered.error);
      fs.rmSync(broken.program);
      const missing = await ask(page);
      ok("a missing extractor is explained", !missing.ok && /is missing/.test(missing.error), missing.error);
    } finally {
      ok("the app quits by itself", await app.quit());
      sockets.forEach((s) => s.destroy());
      proxy.close();
    }
  },
};

const names = chosen.length ? chosen : Object.keys(scenarios);
await Promise.all(names.map((name) => scenarios[name]().catch((error) => check(name)("ran to the end", false, error.message))));
fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
