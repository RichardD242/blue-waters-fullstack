// Saving several open tabs into a trip pack, one after the other, in the main process: the job goes
// on when the page that started it is closed, and one page that can't be saved never stops the rest.
//
// - only the tabs someone ticked, only web pages, never private tabs or private mode
// - a page that's already in the offline library is added as it is, not saved a second time
// - a tab that's asleep is loaded in a hidden page of the same session; the tab itself isn't touched
// - pages with an open sign-in form are left out of a bulk save, with the reason
// - cancelling keeps what was saved so far, and says so

const { BrowserWindow, net } = require("electron");
const { randomUUID } = require("node:crypto");

const LOAD_MS = 45_000;
const SETTLE_MS = 1200;
const MAX_PAGES = 60;
const isWebUrl = (url) => /^https?:\/\//i.test(String(url));

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let job = null;
let running = null;
let stop = null; // ends whatever the job is waiting for right now
let onChange = () => {};

const snapshot = () => (job ? { ...job, pages: job.pages.map(({ tabId: _tab, ...p }) => ({ ...p })) } : null);
const push = () => onChange(snapshot());

/** load an address in a hidden page: no windows, no sound, the web only */
async function loadHidden(url, partition, { signal } = {}) {
  const hidden = new BrowserWindow({
    show: false,
    width: 1280,
    height: 900,
    webPreferences: { partition, sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  const wc = hidden.webContents;
  wc.setWindowOpenHandler(() => ({ action: "deny" }));
  wc.setAudioMuted(true);
  let status = 0;
  wc.on("did-navigate", (_event, _url, code) => (status = code));
  for (const name of ["will-navigate", "will-redirect"]) wc.on(name, (event) => !isWebUrl(event.url) && event.preventDefault());
  const close = () => !hidden.isDestroyed() && hidden.destroy();
  let timer;
  try {
    await Promise.race([
      hidden.loadURL(url),
      new Promise((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), LOAD_MS);
        signal?.addEventListener("abort", () => reject(new Error("cancelled")), { once: true });
      }),
    ]);
    await wait(SETTLE_MS); // let late content settle
    return { contents: wc, status, close };
  } catch (error) {
    close();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** a tab that's still loading gets some time to finish */
async function loaded(tab, signal) {
  const end = Date.now() + LOAD_MS;
  while (tab.view && tab.loading && Date.now() < end && !signal.aborted) await wait(200);
}

async function savePage(page, { library, tabs, partition }, signal) {
  const known = library.savedCopy(page.url);
  if (known) return { ok: true, item: known, reused: true };
  const tab = tabs().find((t) => t.id === page.tabId && !t.private);
  if (tab?.view && tab.url === page.url) {
    await loaded(tab, signal);
    if (signal.aborted) return { cancelled: true };
    if (tab.crashed) return { ok: false, error: "this tab stopped working. reload it and try again" };
    if (tab.view && !tab.error && !tab.view.webContents.isDestroyed() && tab.url === page.url) {
      if (tab.status >= 400) return { ok: false, error: `the website answered with an error (${tab.status})` };
      return library.savePage(tab.view.webContents, { skipSignIn: true });
    }
  }
  // asleep, closed, gone somewhere else or it never loaded: load the address on its own
  if (!net.isOnline()) return { ok: false, error: "this page isn't loaded and you're offline" };
  let hidden;
  try {
    hidden = await loadHidden(page.url, partition, { signal });
  } catch {
    if (signal.aborted) return { cancelled: true };
    return { ok: false, error: "the page couldn't be loaded" };
  }
  try {
    if (signal.aborted) return { cancelled: true };
    if (hidden.status >= 400) return { ok: false, error: `the website answered with an error (${hidden.status})` };
    return await library.savePage(hidden.contents, { skipSignIn: true, address: page.url });
  } finally {
    hidden.close();
  }
}

async function run(deps) {
  const controller = new AbortController();
  stop = () => controller.abort();
  for (const page of job.pages) {
    if (page.state !== "waiting") continue;
    if (controller.signal.aborted) break;
    page.state = "saving";
    push();
    const result = await savePage(page, deps, controller.signal).catch(() => ({ ok: false, error: "the page couldn't be saved" }));
    if (result.ok) {
      const pack = deps.packs.addItems(job.packId, [result.item.id]);
      if (pack) Object.assign(page, { state: result.reused ? "reused" : "saved", itemId: result.item.id, title: result.item.title, error: "" });
      else Object.assign(page, { state: "failed", itemId: result.item.id, error: "saved to the library, but the trip pack is gone" });
    } else if (result.cancelled) page.state = "waiting";
    else Object.assign(page, { state: "failed", error: result.error });
    push();
  }
  for (const page of job.pages) if (page.state === "waiting") page.state = "cancelled";
  job.state = controller.signal.aborted ? "cancelled" : "done";
  stop = null;
  running = null;
  push();
}

/** deps: { library, packs, tabs(), partition } */
function start({ packId, pages }, deps) {
  if (running) return { ok: false, error: "other pages are still being saved" };
  const pack = deps.packs.get(packId);
  if (!pack) return { ok: false, error: "this trip pack doesn't exist anymore" };
  const list = pages.slice(0, MAX_PAGES);
  if (list.length === 0) return { ok: false, error: "choose at least one page" };
  job = {
    id: randomUUID(),
    packId: pack.id,
    packName: pack.name,
    state: "saving",
    pages: list.map((p) => ({ tabId: p.tabId, url: p.url, title: p.title || p.url, state: "waiting", error: "", itemId: null })),
  };
  running = run(deps);
  push();
  return { ok: true, id: job.id };
}

/** once more for everything that didn't make it */
function retry(deps) {
  if (running || !job) return false;
  if (!deps.packs.get(job.packId)) return false;
  let any = false;
  for (const page of job.pages) {
    if (page.state !== "failed" && page.state !== "cancelled") continue;
    Object.assign(page, { state: "waiting", error: "" });
    any = true;
  }
  if (!any) return false;
  job.state = "saving";
  running = run(deps);
  push();
  return true;
}

function cancel() {
  if (!stop) return false;
  stop();
  return true;
}

function dismiss() {
  if (running) return;
  job = null;
  push();
}

module.exports = {
  start,
  retry,
  cancel,
  dismiss,
  status: snapshot,
  busy: () => Boolean(running),
  /** when a running job has come to its end */
  settled: () => running ?? Promise.resolve(),
  loadHidden,
  setOnChange: (fn) => (onChange = fn),
};
