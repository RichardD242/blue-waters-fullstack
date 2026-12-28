// Fjord Ranger main process.
//   window ("chrome"): tab bar, toolbar, full-window screens (lock, intro, name, environment picker)
//   tabs:              real Chromium pages (WebContentsView) owned by the TabManager (tabs.cjs)
//   fjord:// pages:    home, search, history, offline, settings, suggestions (protocol.cjs)
//   data:              app.json + per-environment JSON files (store.cjs), military mode in memory

const { app, BrowserWindow, dialog, ipcMain, net, session } = require("electron");
const path = require("node:path");

// a separate profile folder, for testing a build without touching the real one (never set normally)
if (process.env.FJORD_RANGER_USER_DATA && path.isAbsolute(process.env.FJORD_RANGER_USER_DATA)) {
  app.setPath("userData", process.env.FJORD_RANGER_USER_DATA);
}
const fs = require("node:fs");
const hybrid = require("./search/hybrid.cjs");
const searchSettings = require("./settings.cjs");
const library = require("./library.cjs");
const packs = require("./packs.cjs");
const localIndex = require("./localindex.cjs");
const downloads = require("./downloads.cjs");
const bookmarksIo = require("./bookmarks-io.cjs");
const permissions = require("./permissions.cjs");
const chromeImport = require("./chrome-import.cjs");
const backup = require("./backup.cjs");
const maps = require("./maps.cjs");
const coverage = require("./coverage.cjs");
const atlas = require("./atlas.cjs");
const capture = require("./capture.cjs");
const store = require("./store.cjs");
const { registerFjordScheme, serveFjordOn, isFjordUrl } = require("./protocol.cjs");
const { TabManager, HOME, PARTITIONS } = require("./tabs.cjs");

registerFjordScheme();

// websites see the chromium fjord ranger is built on, like any chrome-based browser. electron's default
// adds "Electron/…" and the app's name, which search engines treat as an automated client
// ("unusual traffic" pages instead of results)
app.userAgentFallback = app.userAgentFallback
  .replace(/\sElectron\/[\d.]+/i, "")
  .replace(new RegExp(`\\s${app.getName().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\/[\\d.]+`, "i"), "")
  .replace(/\sfjord[-\s]?ranger\/[\d.]+/i, "");

const DEV_SERVER_URL = process.env.ELECTRON_START_URL;
const MEMORY_PARTITIONS = ["military"];
const LOCK_CHECK_MS = 5000;

/** @type {BrowserWindow | null} */
let win = null;
/** @type {TabManager | null} */
let tabs = null;
let uiScreen = "fullscreen"; // what the window shows: "browser" or a full-window screen

// ---------- sessions ----------

/** a memory-only session where no site may use camera, microphone, location, notifications, … */
function lockDown(ses) {
  ses.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  ses.setSpellCheckerEnabled(false);
}

/** https pages that load parts of themselves over plain http are only partly secure */
const watched = new WeakSet();
function watchConnections(ses) {
  if (watched.has(ses)) return;
  watched.add(ses);
  ses.webRequest.onCompleted({ urls: ["http://*/*", "ws://*/*"] }, (details) => {
    if (details.resourceType !== "mainFrame" && details.webContentsId) tabs?.markMixed(details.webContentsId);
  });
}

// ---------- private sessions ----------
// every private session gets its own in-memory partition ("private-1", "private-2", …). when it ends,
// the old partition is wiped in the background while new private tabs already use the next one, so
// a cleanup can never reach a newly opened private session.

let privateGeneration = 1;
const preparedPrivate = new Set();
const currentPrivatePartition = () => `private-${privateGeneration}`;

function privatePartition() {
  const name = currentPrivatePartition();
  if (!preparedPrivate.has(name)) {
    preparedPrivate.add(name);
    const ses = session.fromPartition(name);
    lockDown(ses);
    watchConnections(ses);
    serveFjordOn(ses, DEV_SERVER_URL);
    downloads.attach(ses, name);
  }
  return name;
}

/** the private session ends: its cookies, storage, cache, zoom and downloads list go */
function endPrivateSession() {
  const name = currentPrivatePartition();
  privateGeneration++;
  if (!preparedPrivate.has(name)) return Promise.resolve();
  preparedPrivate.delete(name);
  downloads.forgetPartition(name);
  tabs?.forgetZoom(name);
  return clearSession(name).catch(() => {});
}

// ---------- the offline viewer ----------
// saved pages, pdfs and documents open in their own in-memory session: nothing from them may reach
// the network or any other file, only the library file itself (and chromium's own pdf viewer)

const OFFLINE_PARTITION = "fjord-offline";
let offlinePrepared = false;
const ALLOWED_IN_VIEWER = /^(data|blob|chrome-extension|chrome|devtools|cid):/i;

function offlinePartition() {
  if (!offlinePrepared) {
    offlinePrepared = true;
    const ses = session.fromPartition(OFFLINE_PARTITION);
    lockDown(ses);
    ses.webRequest.onBeforeRequest({ urls: ["<all_urls>"] }, (details, callback) => {
      const url = details.url;
      const allowed = ALLOWED_IN_VIEWER.test(url) || (/^file:/i.test(url) && library.isLibraryFile(url));
      callback({ cancel: !allowed });
    });
  }
  return OFFLINE_PARTITION;
}

function setupSessions() {
  for (const name of MEMORY_PARTITIONS) lockDown(session.fromPartition(name));
  // military mode also asks every site not to track (Do Not Track + Global Privacy Control)
  session.fromPartition("military").webRequest.onBeforeSendHeaders((details, callback) => {
    details.requestHeaders["DNT"] = "1";
    details.requestHeaders["Sec-GPC"] = "1";
    callback({ requestHeaders: details.requestHeaders });
  });
  // every environment asks before a site may use camera, microphone, location or notifications
  for (const key of ["bluewaters", "whitehighlands", "offroad"]) {
    permissions.attach(session.fromPartition(PARTITIONS[key]), key, () => win);
  }
  // the default session only shows fjord ranger's own overlay: nothing may ask for anything there
  session.defaultSession.setPermissionRequestHandler((_c, _p, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  // fjord:// must be served in every session a tab can use
  for (const [name, ses] of [["default", session.defaultSession], ...Object.values(PARTITIONS).map((p) => [p, session.fromPartition(p)])]) {
    serveFjordOn(ses, DEV_SERVER_URL);
    downloads.attach(ses, name);
  }
  for (const p of Object.values(PARTITIONS)) watchConnections(session.fromPartition(p));
}

async function clearSession(name) {
  const ses = session.fromPartition(name);
  await ses.clearStorageData();
  await ses.clearCache();
  await ses.clearAuthCache();
  await ses.clearHostResolverCache();
}

// ---------- who is asking? ----------

const isWindowUrl = (url) => (DEV_SERVER_URL ? url.startsWith(DEV_SERVER_URL) : url.startsWith("file:"));

/** "ui" = the main window, "fjord" = a fjord:// page in a tab, "overlay" = the suggestion dropdown */
function senderKind(event) {
  const frame = event.senderFrame;
  if (!frame || frame !== event.sender.mainFrame) return null;
  const url = frame.url ?? "";
  if (win && event.sender === win.webContents && isWindowUrl(url)) return "ui";
  if (tabs?.overlay && event.sender === tabs.overlay.webContents && url.startsWith("fjord://suggestions")) return "overlay";
  if (isFjordUrl(url) && tabs?.tabFor(event.sender)) return "fjord";
  return null;
}

const handle = (channel, kinds, fn) =>
  ipcMain.handle(channel, (event, ...args) => {
    const kind = senderKind(event);
    if (!kind || !kinds.includes(kind)) throw new Error("refused");
    return fn(event, kind, ...args);
  });

const listen = (channel, kinds, fn) =>
  ipcMain.on(channel, (event, ...args) => {
    const kind = senderKind(event);
    if (kind && kinds.includes(kind)) fn(event, ...args);
  });

// ---------- broadcasting ----------

function fjordContents() {
  const list = [];
  for (const tab of tabs?.tabs ?? []) {
    const wc = tab.view?.webContents;
    if (wc && !wc.isDestroyed() && isFjordUrl(wc.getURL())) list.push(wc);
  }
  if (tabs?.overlay && !tabs.overlay.webContents.isDestroyed()) list.push(tabs.overlay.webContents);
  return list;
}

function broadcast(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
  for (const wc of fjordContents()) wc.send(channel, payload);
}

const broadcastApp = () => broadcast("app:changed", store.publicApp());
const broadcastData = (kind) => broadcast("data:changed", { kind });

// ---------- keeping tabs in step with the app state ----------

let lastLocked = null;

/** which environment's tabs should be loaded, and may a page be visible right now? */
function syncTabs() {
  if (!tabs) return;
  const state = store.getApp();
  const wanted = state.name !== null && state.environment ? store.dataKeyFor(state) : null;
  const previous = tabs.dataKey;
  if (wanted !== previous) {
    if (wanted) tabs.load(wanted);
    else tabs.unload();
    // leaving military mode: its website session and its memory store are wiped
    if (previous === "military") {
      store.dropMilitary();
      clearSession("military").catch(() => {});
      downloads.forgetPartition("military");
    }
    // leaving an environment closes its private tabs too
    endPrivateSession();
  }
  // fjord atlas works only in offroad mode: leaving it stops a map that's being made
  if (state.mode !== "offroad" && atlas.busy()) atlas.cancel("stopped because offroad mode was turned off");
  // pages being saved belong to the environment that was left
  if (wanted !== previous) capture.cancel();
  const locked = store.isLocked(state);
  tabs.setVisible(uiScreen === "browser" && !locked && Boolean(wanted));
  if (locked !== lastLocked) {
    lastLocked = locked;
    broadcastApp();
  }
}

// ---------- keyboard shortcuts (work while a website has focus) ----------

function focusAddressBar() {
  if (!win) return;
  win.webContents.focus();
  win.webContents.send("ui:focus-address");
}

function onShortcut(event, input) {
  if (input.type !== "keyDown" || !tabs || !tabs.visible) return;
  const mod = input.control || input.meta;
  const key = input.key.toLowerCase();
  const act = (fn) => {
    event.preventDefault();
    fn();
  };
  if (mod && !input.shift && !input.alt && key === "s") return act(() => (win?.webContents.focus(), win?.webContents.send("ui:save-menu")));
  if (mod && !input.shift && key === "t") return act(() => (tabs.create({ url: HOME }), focusAddressBar()));
  if (mod && input.shift && key === "t") return act(() => tabs.reopenClosed());
  if (mod && key === "w") return act(() => tabs.close(tabs.activeId));
  if (mod && key === "l") return act(focusAddressBar);
  if ((mod && key === "r") || input.key === "F5") return act(() => tabs.reload());
  if (input.alt && input.key === "ArrowLeft") return act(() => tabs.back());
  if (input.alt && input.key === "ArrowRight") return act(() => tabs.forward());
  if (mod && input.key === "Tab") return act(() => tabs.cycle(input.shift ? -1 : 1));
  if (mod && /^[1-9]$/.test(input.key)) return act(() => tabs.activateIndex(input.key === "9" ? -1 : Number(input.key) - 1));
  // find on page
  if (mod && !input.shift && key === "f") return act(() => (win?.webContents.focus(), win?.webContents.send("ui:find", { open: true })));
  if (tabs.finding && (input.key === "F3" || (mod && key === "g"))) {
    return act(() => win?.webContents.send("ui:find", { step: input.shift ? -1 : 1 }));
  }
  if (tabs.finding && input.key === "Escape") return act(() => (tabs.stopFind(), win?.webContents.send("ui:find", { open: false })));
  // zoom: ctrl + / ctrl - / ctrl 0 (with or without shift, main keys and number pad)
  if (mod && (input.key === "=" || input.key === "+" || input.code === "NumpadAdd")) return act(() => tabs.zoomActive(1));
  if (mod && (input.key === "-" || input.key === "_" || input.code === "NumpadSubtract")) return act(() => tabs.zoomActive(-1));
  if (mod && (input.key === "0" || input.code === "Numpad0")) return act(() => tabs.zoomActive(0));
}

// ---------- window ----------

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 760,
    minHeight: 480,
    backgroundColor: "#ffffff",
    autoHideMenuBar: true,
    icon: path.join(__dirname, "..", "public", "fjordranger", "logo.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload-ui.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  tabs = new TabManager(win, {
    devServerUrl: DEV_SERVER_URL,
    onShortcut,
    isOfflineFile: library.isLibraryFile,
    // a tab showing a saved copy says so (title, original source, saved date)
    describeOffline: (url) => {
      const item = library.itemForUrl(url);
      return item ? { id: item.id, title: item.title, sourceUrl: item.sourceUrl, savedAt: item.savedAt, kind: item.kind } : null;
    },
    // a history file that can't be written right now never interrupts browsing
    onVisit: (tab, url) => {
      const key = tabs?.dataKey;
      try {
        hybrid.indexVisit(key, store.addVisit(key, { url, title: tab.title }));
        broadcastData("history");
      } catch (error) {
        console.error("fjord history:", error.message);
      }
    },
    onLastPrivateClosed: () => endPrivateSession(),
    privatePartition,
    offlinePartition,
    onFound: (result) => win?.webContents.send("find:result", result),
    hasDownloads: (contents) => downloads.busyFor(contents),
    // right click, "search the web for …": a new tab next to the page, in the same kind of session
    onSearch: (text, tab) => {
      const target = hybrid.resolve(text, "web", store.getApp().mode);
      if (!target) return;
      if (target.query && !tab.private && tabs?.dataKey !== "military") {
        store.addHistory(tabs.dataKey, target.query);
        hybrid.reindex(tabs.dataKey, "queries");
        broadcastData("history");
      }
      tabs?.create({ url: target.url, private: tab.private, afterId: tab.id });
    },
    savedCopy: library.savedCopy,
    pageKey: library.pageKey,
    // right click on marked text: keep it as a note, with where it's from
    passageMenu: (tab, text) => {
      const from = passageSource(tab);
      if (!from) return [];
      const keep = (pack) => {
        const note = library.createHighlight({ quote: text, ...from });
        if (!note) return;
        if (pack) packs.addItems(pack.id, [note.id]);
        win?.webContents.send("ui:notice", {
          id: tab.id,
          text: pack ? `passage kept in ${pack.name}` : "passage kept in the offline library",
          label: pack ? "open trip pack" : "open the note",
          url: pack ? `fjord://packs/${pack.id}` : `fjord://offline/${note.id}`,
        });
      };
      const list = packs.names().slice(0, 8);
      if (list.length === 0) return [{ label: "keep passage as a note", click: () => keep(null) }];
      return [
        {
          label: "keep passage",
          submenu: [{ label: "in the library", click: () => keep(null) }, { type: "separator" }, ...list.map((p) => ({ label: `in ${p.name.replace(/&/g, "&&")}`, click: () => keep(p) }))],
        },
      ];
    },
    onSaveOffline: async (tab) => {
      const wc = tab.view?.webContents;
      if (!wc || tab.private || tabs?.dataKey === "military") return;
      win?.webContents.send("ui:saving", { id: tab.id });
      const result = await library.savePage(wc).catch(() => ({ ok: false, error: "the page couldn't be saved" }));
      win?.webContents.send("ui:saved", { id: tab.id, ok: result.ok, error: result.ok ? "" : result.error });
    },
    onTitle: (_tab, url, title) => {
      const key = tabs?.dataKey;
      try {
        hybrid.indexVisit(key, store.updateVisitTitle(key, url, title));
      } catch (error) {
        console.error("fjord history:", error.message);
      }
    },
    // clicking into a page closes the address bar's dropdown
    onPageFocus: () => win?.webContents.send("suggestions:dismiss"),
  });

  if (DEV_SERVER_URL) win.loadURL(DEV_SERVER_URL);
  else win.loadFile(path.join(__dirname, "..", "dist", "index.html"));

  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  win.webContents.on("before-input-event", onShortcut);
  // the window's own page crashed: draw it again (the tabs live on in the main process)
  win.webContents.on("render-process-gone", (_event, details) => {
    if (details?.reason !== "clean-exit" && win && !win.isDestroyed()) win.webContents.reload();
  });
  win.on("closed", () => {
    tabs?.saveNow();
    win = null;
  });

  syncTabs();
}

// ---------- IPC: app state (window + fjord pages) ----------

handle("app:get", ["ui", "fjord", "overlay"], () => store.publicApp());

handle("app:set", ["ui", "fjord"], (_event, _kind, patch) => {
  if (!patch || typeof patch !== "object") return store.publicApp();
  store.setAppFields(patch);
  syncTabs();
  broadcastApp();
  return store.publicApp();
});

handle("app:lock", ["ui", "fjord"], () => {
  store.lock();
  syncTabs(); // hides every page immediately
  broadcastApp();
  return true;
});

handle("app:unlock", ["ui"], (_event, _kind, pin) => {
  const ok = store.unlock(pin);
  syncTabs();
  broadcastApp();
  return ok;
});

// while the app is locked, nothing may change or remove the passcode, or wipe or replace the data
const locked = () => store.isLocked();

handle("app:set-passcode", ["ui", "fjord"], (_event, _kind, pin) => {
  if (locked()) return false;
  const ok = store.setPasscode(pin);
  broadcastApp();
  return ok;
});

handle("app:remove-passcode", ["ui", "fjord"], () => {
  if (locked()) return false;
  store.removePasscode();
  syncTabs();
  broadcastApp();
  return true;
});

handle("app:migrate", ["ui"], (_event, _kind, data) => {
  const done = store.migrate(data);
  syncTabs();
  broadcastApp();
  return done;
});

handle("app:clear-all", ["ui", "fjord"], async () => {
  if (locked()) return false;
  tabs?.unload();
  for (const name of Object.values(PARTITIONS)) await clearSession(name).catch(() => {});
  await endPrivateSession();
  library.clearAll();
  packs.clearAll();
  store.clearAll();
  hybrid.rebuildAll();
  win?.webContents.reload();
  syncTabs();
  return true;
});

// ---------- IPC: window UI ----------

listen("ui:screen", ["ui"], (_event, screen) => {
  uiScreen = screen === "browser" ? "browser" : "fullscreen";
  syncTabs();
});

handle("tabs:get", ["ui"], () => tabs?.state());
listen("tabs:show-page", ["ui"], (_event, url) => isFjordUrl(url) && tabs?.showPage(String(url)));
listen("tabs:create", ["ui"], (_event, options) => {
  tabs?.create({ url: HOME, private: Boolean(options?.private) });
  focusAddressBar();
});
listen("tabs:close", ["ui"], (_event, id) => tabs?.close(id));
listen("tabs:activate", ["ui"], (_event, id) => tabs?.activate(id));
listen("tabs:navigate", ["ui"], (_event, url) => {
  if (/^https?:\/\//i.test(url) || isFjordUrl(url)) tabs?.navigate(url);
});
listen("tabs:back", ["ui"], () => tabs?.back());
listen("tabs:forward", ["ui"], () => tabs?.forward());
listen("tabs:reload", ["ui"], () => tabs?.reload());
listen("tabs:stop", ["ui"], () => tabs?.stop());
listen("tabs:bounds", ["ui"], (_event, rect) => tabs?.setBounds(rect));
listen("tabs:reopen", ["ui"], () => tabs?.reopenClosed());
listen("tabs:move", ["ui"], (_event, id, index) => tabs?.move(String(id), Number(index)));
listen("tabs:pin", ["ui"], (_event, id, pinned) => tabs?.setPinned(String(id), Boolean(pinned)));
listen("tabs:duplicate", ["ui"], (_event, id) => tabs?.duplicate(String(id)));
listen("tabs:mute", ["ui"], (_event, id, muted) => tabs?.setMuted(String(id), Boolean(muted)));
listen("tabs:menu", ["ui"], (_event, id) => tabs?.tabMenu(String(id)));
listen("tabs:zoom", ["ui"], (_event, delta) => tabs?.zoomActive(Math.sign(Number(delta) || 0)));
listen("find:query", ["ui"], (_event, text, options) =>
  tabs?.findInActive(String(text ?? ""), { forward: options?.forward !== false, next: Boolean(options?.next) }),
);
listen("find:stop", ["ui"], () => tabs?.stopFind());
// the page in the active tab. pack: an id, "new" for a new trip pack, or null for the library only.
// into a pack, a copy that's already here is used as it is
handle("tabs:save-offline", ["ui"], async (_event, _kind, target) => {
  const tab = tabs?.active;
  if (!tab || tab.private || tabs.dataKey === "military") return { ok: false, error: "private pages are never saved" };
  const known = target ? library.savedCopy(tab.url) : null;
  const result = known ? { ok: true, item: known, reused: true } : await library.savePage(tab.view?.webContents).catch(() => ({ ok: false, error: "the page couldn't be saved" }));
  if (!result.ok || !target) return result;
  const pack = target === "new" ? packs.create({ name: "new trip" }) : packs.get(String(target));
  if (!pack) return { ok: false, error: "saved to the library, but this trip pack doesn't exist anymore" };
  packs.addItems(pack.id, [result.item.id]);
  return { ...result, pack: { id: pack.id, name: pack.name } };
});

// suggestion overlay: shown by the window, clicked in the overlay
listen("suggestions:show", ["ui"], (_event, data, rect) => tabs?.showOverlay(data, rect));
listen("suggestions:hide", ["ui"], () => tabs?.hideOverlay());
listen("suggestions:pick", ["overlay"], (_event, index) => win?.webContents.send("suggestions:picked", Number(index)));
listen("suggestions:hover", ["overlay"], (_event, index) => win?.webContents.send("suggestions:hovered", Number(index)));
listen("suggestions:size", ["overlay"], (_event, height) => tabs?.sizeOverlay(height));
// the overlay page asks for the current list once it has started (data sent earlier would be lost)
listen("suggestions:ready", ["overlay"], () => tabs?.sendOverlayData());

// ---------- IPC: fjord pages ----------

/** is the asking page (or, for the window, the active tab) private? */
function askerIsPrivate(event, kind) {
  if (kind === "ui") return Boolean(tabs?.active?.private);
  return Boolean(tabs?.tabFor(event.sender)?.private);
}

const dataKey = () => tabs?.dataKey ?? store.dataKeyFor();
const noTraces = (event, kind) => dataKey() === "military" || askerIsPrivate(event, kind);
const isWebUrl = (url) => /^https?:\/\//i.test(String(url));

/** load a url in the asking fjord page's own tab, or (for the window) in the active tab */
function navigateFor(event, kind, url) {
  if (kind === "ui") tabs?.navigate(url);
  else {
    // through the tab manager, so saved files get the offline viewer
    const tab = tabs?.tabFor(event.sender);
    if (tab) tabs.navigateTab(tab, url);
    else event.sender.loadURL(url).catch(() => {});
  }
}

handle("page:info", ["fjord", "overlay"], (event) => ({
  private: Boolean(tabs?.tabFor(event.sender)?.private),
  military: tabs?.dataKey === "military",
  mode: store.getApp().mode,
  online: net.isOnline(),
  version: require("../package.json").version,
}));

// fjord pages may send their own tab to a website, another fjord page, or a saved library file
handle("page:navigate", ["fjord"], (event, _kind, url) => {
  if (isWebUrl(url) || isFjordUrl(url) || library.isLibraryFile(url)) {
    navigateFor(event, "fjord", url);
    return true;
  }
  return false;
});

// ---------- search: one way in for every search box ----------

let lastDispatch = { key: "", at: 0 };

handle("search:dispatch", ["ui", "fjord"], (event, kind, text, scope) => {
  const target = hybrid.resolve(text, ["web", "local", "auto"].includes(scope) ? scope : "auto", store.getApp().mode);
  if (!target) return null;
  // the same thing twice in a row (double enter, double click) only opens once
  const dedupeKey = `${event.sender.id}:${target.url}`;
  if (lastDispatch.key === dedupeKey && Date.now() - lastDispatch.at < 700) return target;
  lastDispatch = { key: dedupeKey, at: Date.now() };
  if (target.query && !noTraces(event, kind)) {
    store.addHistory(dataKey(), target.query);
    hybrid.reindex(dataKey(), "queries");
    broadcastData("history");
  }
  navigateFor(event, kind, target.url);
  return target;
});

// suggestions come only from this computer: history, bookmarks, open tabs, saved resources
// private tabs are only ever suggested inside private tabs
handle("suggest", ["ui", "fjord"], (event, kind, text) => {
  const privateAsker = askerIsPrivate(event, kind);
  const open = (tabs?.state().tabs ?? []).filter((t) => privateAsker || !t.private);
  return hybrid.suggest(text, { key: dataKey(), tabs: open, mode: store.getApp().mode });
});

handle("suggestion:open", ["ui", "fjord"], (event, kind, item) => {
  if (!item || typeof item !== "object") return false;
  const value = String(item.value ?? "");
  if (item.type === "tab" && tabs?.tabs.some((t) => t.id === item.tabId)) {
    tabs.activate(item.tabId);
    return true;
  }
  if (["visit", "bookmark", "page", "tab"].includes(item.type) && (isWebUrl(value) || isFjordUrl(value))) {
    navigateFor(event, kind, value);
    return true;
  }
  if (item.type === "saved") return openLibraryItem(event, kind, value);
  const scope = item.type === "device" ? "local" : item.type === "search" ? "web" : "auto";
  const target = hybrid.resolve(value, scope, store.getApp().mode);
  if (!target) return false;
  if (target.query && !noTraces(event, kind)) {
    store.addHistory(dataKey(), target.query);
    hybrid.reindex(dataKey(), "queries");
    broadcastData("history");
  }
  navigateFor(event, kind, target.url);
  return true;
});

handle("local:search", ["fjord"], (_event, _kind, query) => hybrid.searchLocal(String(query ?? ""), dataKey()));

handle("search-settings:get", ["fjord"], () => searchSettings.publicSettings());
handle("search-settings:set", ["fjord"], (_event, _kind, patch) => searchSettings.write(patch && typeof patch === "object" ? patch : {}));

// ---------- keeping passages ----------

/** where marked text in this tab comes from, or null when it can't be kept (private, other pages) */
function passageSource(tab) {
  if (tab.private || tabs?.dataKey === "military") return null;
  if (isWebUrl(tab.url)) return { sourceTitle: tab.title, sourceUrl: tab.url };
  const reading = tab.url.match(/^fjord:\/\/offline\/([0-9a-f-]{36})$/i)?.[1];
  const item = reading ? library.get(reading) : library.itemForUrl(tab.url);
  if (!item || item.kind === "note") return null;
  return { sourceTitle: item.title, sourceUrl: item.sourceUrl, fromItem: item.id };
}

// ---------- saving open tabs into a trip pack ----------

const captureDeps = () => ({
  library,
  packs,
  tabs: () => tabs?.tabs ?? [],
  partition: PARTITIONS[dataKey()],
});
capture.setOnChange((job) => {
  for (const tab of tabs?.tabs ?? []) {
    const wc = tab.view?.webContents;
    if (!tab.private && wc && !wc.isDestroyed() && isFjordUrl(wc.getURL())) wc.send("capture:changed", job);
  }
});
const captureHandle = (channel, fn) =>
  handle(channel, ["fjord"], (event, kind, ...args) => {
    if (noTraces(event, kind) || locked()) throw new Error("refused");
    return fn(event, ...args);
  });
// the open websites someone can choose from: this environment's, never private ones, each address once
handle("capture:tabs", ["fjord"], (event, kind) => {
  if (noTraces(event, kind)) return { private: true, tabs: [] };
  const seen = new Set();
  const list = [];
  for (const tab of tabs?.tabs ?? []) {
    if (tab.private || !isWebUrl(tab.url)) continue;
    const key = library.pageKey(tab.url);
    if (seen.has(key)) continue;
    seen.add(key);
    const copy = library.savedCopy(tab.url);
    list.push({ id: tab.id, url: tab.url, title: tab.title || tab.url, saved: copy ? { id: copy.id, savedAt: copy.updatedAt ?? copy.savedAt } : null, problem: tab.error ? "this page didn't load" : "" });
  }
  return { private: false, tabs: list };
});
captureHandle("capture:status", () => capture.status());
captureHandle("capture:start", (_event, packId, tabIds) => {
  const chosen = new Set(Array.isArray(tabIds) ? tabIds.map(String) : []);
  const pages = (tabs?.tabs ?? []).filter((t) => chosen.has(t.id) && !t.private && isWebUrl(t.url)).map((t) => ({ tabId: t.id, url: t.url, title: t.title }));
  return capture.start({ packId: String(packId), pages }, captureDeps());
});
captureHandle("capture:retry", () => capture.retry(captureDeps()));
captureHandle("capture:cancel", () => capture.cancel());
captureHandle("capture:dismiss", () => capture.dismiss());

// ---------- the offline library ----------

library.setOnChange((item, removed) => {
  if (removed && item) packs.forgetItem(item.id);
  hybrid.reindexLibrary();
  broadcastData("library");
  tabs?.push(); // the save button shows whether a tab's page is saved
});
library.setOnReplaced((oldId, newId) => packs.replaceItem(oldId, newId));
packs.setOnChange(() => {
  hybrid.reindexPacks();
  broadcastData("packs");
});
// a coverage check finished: pack readiness may have changed
coverage.setOnChange(() => broadcastData("packs"));

/** search inside the library only (the library page's search field) */
handle("library:search", ["fjord"], (_event, _kind, query) => {
  try {
    return localIndex.search(String(query ?? ""), ["library"], ["resource"]).map((r) => ({ itemId: r.meta?.itemId, snippet: r.snippet }));
  } catch {
    return [];
  }
});

/** save a fresh copy of a page from its original address (only when online, in a hidden window) */
handle("library:refresh", ["fjord"], async (_event, _kind, id) => {
  const item = library.get(String(id));
  if (!item || !isWebUrl(item.sourceUrl)) return { ok: false, error: "this item has no web address to update from" };
  if (!net.isOnline()) return { ok: false, error: "you're offline" };
  if (item.kind === "pdf") return library.savePdf(item.sourceUrl, session.fromPartition(PARTITIONS[dataKey()] ?? PARTITIONS.bluewaters), item.title);
  let page;
  try {
    page = await capture.loadHidden(item.sourceUrl, PARTITIONS[dataKey()] ?? PARTITIONS.bluewaters);
  } catch {
    return { ok: false, error: "the page couldn't be loaded" };
  }
  try {
    if (page.status >= 400) return { ok: false, error: `the website answered with an error (${page.status}), your copy wasn't changed` };
    return await library.savePage(page.contents, { address: item.sourceUrl });
  } finally {
    page.close();
  }
});

/** viewers for things chromium can't show by itself live at fjord://offline/<id> */
function openLibraryItem(event, kind, id) {
  const item = library.get(String(id));
  if (!item) return false;
  // routes and maps open in fjord maps; notes in their own editor; everything else in the offline viewer
  if (item.kind === "route" || item.kind === "map") {
    navigateFor(event, kind, `fjord://maps?item=${encodeURIComponent(item.id)}`);
    return true;
  }
  if (item.kind !== "note" && !item.available) return false;
  navigateFor(event, kind, item.kind === "note" ? `fjord://offline/${item.id}` : item.fileUrl);
  return true;
}

// ---------- fjord maps ----------

maps.onChange(() => {
  for (const wc of fjordContents()) wc.send("maps:changed", maps.regions());
});
handle("maps:regions", ["fjord"], () => maps.regions());
handle("maps:install", ["fjord"], (_event, _kind, regionId) => maps.install(String(regionId)));
listen("maps:cancel", ["fjord"], (_event, regionId) => maps.cancel(String(regionId)));
listen("maps:dismiss", ["fjord"], (_event, regionId) => maps.dismiss(String(regionId)));
// the map view reads map files only here: a library map id and a bounded byte range
handle("maps:read", ["fjord"], async (_event, _kind, itemId, offset, length) => new Uint8Array(await maps.readRange(itemId, offset, length)));
// which parts of a route the chosen maps really cover (the map view draws the gaps)
handle("maps:coverage", ["fjord"], async (_event, _kind, routeId, mapIds) => {
  const route = library.get(String(routeId));
  if (!route || route.kind !== "route" || !route.available) return null;
  const chosen = (Array.isArray(mapIds) ? mapIds : []).map((id) => library.get(String(id))).filter((m) => m?.kind === "map" && coverage.usable(m).ok);
  if (chosen.length === 0) return { best: null, covered: 0, together: 0, maps: [], checked: 0, gaps: [] };
  return coverage.get(route, chosen);
});

// ---------- fjord atlas: making offline maps (offroad mode only) ----------

const ATLAS_URL = /^fjord:\/\/atlas(?=$|[/?#])/i;

/** may this page use atlas? only fjord://atlas itself, in a normal tab, in offroad mode, unlocked */
function atlasGate(event) {
  const tab = tabs?.tabFor(event.sender);
  if (!tab || !ATLAS_URL.test(event.senderFrame?.url ?? "")) return "page";
  if (tab.private) return "private";
  const state = store.getApp();
  if (state.mode !== "offroad") return "mode";
  if (store.isLocked(state)) return "locked";
  return null;
}

const atlasHandle = (channel, fn) =>
  handle(channel, ["fjord"], (event, _kind, ...args) => {
    if (atlasGate(event)) throw new Error("refused");
    return fn(event, ...args);
  });

atlas.onChange((job) => {
  for (const wc of fjordContents()) if (ATLAS_URL.test(wc.getURL())) wc.send("atlas:changed", job);
});
// the page asks first: may it use atlas here, and if not, why ("mode", "private")
handle("atlas:gate", ["fjord"], (event) => ({ reason: atlasGate(event) }));
// the one way into offroad mode from atlas: the user's own click, then atlas opens in an offroad tab
handle("atlas:enter-offroad", ["fjord"], (event) => {
  const reason = atlasGate(event);
  if (reason !== "mode") return false;
  const { search } = new URL(event.senderFrame.url);
  store.setAppFields({ mode: "offroad" });
  syncTabs();
  broadcastApp();
  // the trip pack and route it was opened for come along
  tabs?.create({ url: `fjord://atlas${search}` });
  return true;
});
// a private tab in offroad mode: offer atlas in a normal tab instead
handle("atlas:open-normal", ["fjord"], (event) => {
  if (atlasGate(event) !== "private" || store.getApp().mode !== "offroad") return false;
  tabs?.create({ url: "fjord://atlas" });
  return true;
});
atlasHandle("atlas:status", () => atlas.status());
atlasHandle("atlas:connection", () => atlas.connection());
atlasHandle("atlas:overview", async (_event, offset, length) => new Uint8Array(await atlas.readOverview(offset, length)));
atlasHandle("atlas:existing", (_event, request) => atlas.existing(request ?? {}, { packs }));
atlasHandle("atlas:estimate", (_event, request) => atlas.estimate(request ?? {}, { packs }));
// checks the request and starts the job; the page follows it through "atlas:changed"
atlasHandle("atlas:start", (_event, request) => atlas.start(request ?? {}, { packs }));
atlasHandle("atlas:cancel", () => atlas.cancel());
atlasHandle("atlas:dismiss", () => atlas.dismiss());

handle("library:list", ["fjord"], () => library.list());
handle("library:get", ["fjord"], (_event, _kind, id) => library.get(String(id)));
handle("library:open", ["ui", "fjord"], (event, kind, id) => openLibraryItem(event, kind, id));
handle("library:update", ["fjord"], (_event, _kind, id, patch) => library.update(String(id), patch ?? {}));
handle("library:remove", ["fjord"], (_event, _kind, id) => library.remove(String(id)));
handle("library:note", ["fjord"], (_event, _kind, note) => library.createNote({ title: note?.title, body: note?.body }));
// the reading view: the words of a saved page (never run, never shown as html) and its own pictures
handle("library:article", ["fjord"], (_event, _kind, id) => library.article(String(id)));
handle("library:article-image", ["fjord"], async (_event, _kind, id, address) => {
  const image = await library.articleImage(String(id), address);
  return image && { type: image.type, bytes: new Uint8Array(image.bytes) };
});
handle("library:highlight", ["fjord"], (event, kind, id, quote) => {
  if (noTraces(event, kind)) return null;
  const item = library.get(String(id));
  return item ? library.createHighlight({ quote, sourceTitle: item.title, sourceUrl: item.sourceUrl, fromItem: item.id }) : null;
});
handle("library:import", ["fjord"], async () => {
  const picked = await dialog.showOpenDialog(win, {
    title: "add files to the library",
    properties: ["openFile", "multiSelections"],
    filters: [{ name: "supported files", extensions: library.IMPORT_EXTENSIONS }],
  });
  if (picked.canceled) return { added: [], failed: [] };
  return library.importFiles(picked.filePaths);
});
// route viewer: the gpx points (thinned out to keep it light)
handle("library:route", ["fjord"], (_event, _kind, id) => {
  const file = library.filePath(String(id));
  if (!file || !fs.existsSync(file)) return null;
  return library.readGpx(fs.readFileSync(file, "utf8"), { withLine: true });
});

// ---------- trip packs ----------

handle("packs:list", ["fjord"], () => packs.list());
handle("packs:names", ["ui"], () => packs.names());
handle("packs:get", ["fjord"], (_event, _kind, id) => packs.get(String(id)));
handle("packs:create", ["fjord"], (_event, _kind, info) => packs.create(info ?? {}));
handle("packs:update", ["fjord"], (_event, _kind, id, patch) => packs.update(String(id), patch ?? {}));
handle("packs:duplicate", ["fjord"], (_event, _kind, id) => packs.duplicate(String(id)));
handle("packs:remove", ["fjord"], (_event, _kind, id) => packs.remove(String(id)));
handle("packs:add-items", ["fjord"], (_event, _kind, id, itemIds) => packs.addItems(String(id), Array.isArray(itemIds) ? itemIds.map(String) : []));
handle("packs:remove-item", ["fjord"], (_event, _kind, id, itemId) => packs.removeItem(String(id), String(itemId)));
handle("packs:checklist", ["fjord"], (_event, _kind, id, checklist) => packs.setChecklist(String(id), checklist));
handle("packs:sample", ["fjord"], () => packs.createSample());
handle("packs:remove-sample", ["fjord"], (_event, _kind, id) => packs.removeSample(String(id)));
handle("packs:drop-missing", ["fjord"], (_event, _kind, id) => packs.dropMissing(String(id)));
// resume a trip: its pages (and map) as tabs next to this one, in the environment that's open
handle("packs:open-trip", ["fjord"], (event, _kind, id) => {
  const from = tabs?.tabFor(event.sender);
  const online = net.isOnline();
  const trip = packs.tripPages(String(id), online);
  if (!from || !trip) return null;
  return { ...tabs.openTrip(from, String(id), trip.pages, trip.map), unusable: trip.unusable, online };
});
handle("packs:add-files", ["fjord"], async (_event, _kind, id) => {
  const picked = await dialog.showOpenDialog(win, {
    title: "add files to this pack",
    properties: ["openFile", "multiSelections"],
    filters: [{ name: "supported files", extensions: library.IMPORT_EXTENSIONS }],
  });
  if (picked.canceled) return null;
  const result = await library.importFiles(picked.filePaths);
  packs.addItems(String(id), result.added.map((i) => i.id));
  return result;
});
handle("packs:export", ["fjord"], async (_event, _kind, id) => {
  const pack = packs.get(String(id));
  if (!pack) return { ok: false, error: "pack not found" };
  const safeName = pack.name.replace(/[^a-z0-9äöüß \-_]/gi, "").trim() || "trip";
  const picked = await dialog.showSaveDialog(win, { title: "share trip pack", defaultPath: `${safeName}.fjordpack`, filters: [{ name: "trip pack", extensions: ["fjordpack"] }] });
  if (picked.canceled || !picked.filePath) return null;
  return packs.exportTo(pack.id, picked.filePath);
});
handle("packs:import", ["fjord"], async () => {
  const picked = await dialog.showOpenDialog(win, { title: "open a trip pack", properties: ["openFile"], filters: [{ name: "trip pack", extensions: ["fjordpack"] }] });
  if (picked.canceled || !picked.filePaths[0]) return null;
  return packs.importFrom(picked.filePaths[0]).catch(() => ({ ok: false, error: "this pack couldn't be opened" }));
});

// ---------- history (searches + pages visited) ----------

handle("history:get", ["ui", "fjord"], () => store.getHistory(dataKey()));
handle("history:visits", ["fjord"], () => store.getVisits(dataKey()).slice(0, 500));
handle("history:add", ["ui", "fjord"], (event, kind, query) => {
  if (noTraces(event, kind)) return store.getHistory(dataKey());
  const list = store.addHistory(dataKey(), query);
  hybrid.reindex(dataKey(), "queries");
  broadcastData("history");
  return list;
});
handle("history:remove-visit", ["fjord"], (_event, _kind, url) => {
  store.removeVisit(dataKey(), String(url));
  hybrid.reindex(dataKey(), "history");
  broadcastData("history");
  return true;
});
handle("history:clear", ["fjord"], () => {
  store.clearHistory(dataKey());
  hybrid.reindex(dataKey(), "history");
  broadcastData("history");
  return [];
});

// ---------- bookmarks ----------

const bookmarksChanged = () => {
  hybrid.reindex(dataKey(), "bookmarks");
  broadcastData("bookmarks");
};

// favorites: a few sites on the home page, separate for each environment (none in military mode)
const MAX_FAVORITES = 12;
handle("favorites:get", ["fjord"], () => (dataKey() === "military" ? [] : store.readData(dataKey(), "favorites", [])));
handle("favorites:set", ["fjord"], (_event, _kind, list) => {
  if (dataKey() === "military" || !Array.isArray(list)) return [];
  const seen = new Set();
  const clean = [];
  for (const f of list.slice(0, MAX_FAVORITES)) {
    const url = String(f?.url ?? "").trim();
    if (!isWebUrl(url) || seen.has(url)) continue;
    seen.add(url);
    let title = String(f?.title ?? "").trim().slice(0, 40);
    if (!title) {
      try {
        title = new URL(url).hostname.replace(/^www\./, "");
      } catch {
        continue;
      }
    }
    clean.push({ title, url: url.slice(0, 2000) });
  }
  store.writeData(dataKey(), "favorites", clean);
  return clean;
});

handle("bookmarks:get", ["ui", "fjord"], () => store.getBookmarks(dataKey()));
handle("bookmarks:toggle", ["ui", "fjord"], (_event, _kind, bookmark) => {
  const list = store.toggleBookmark(dataKey(), bookmark);
  bookmarksChanged();
  return list;
});
handle("bookmarks:update", ["fjord"], (_event, _kind, url, patch) => {
  const list = store.updateBookmark(dataKey(), String(url), patch ?? {});
  bookmarksChanged();
  return list;
});
handle("bookmarks:import", ["fjord"], async () => {
  const picked = await dialog.showOpenDialog(win, {
    title: "import bookmarks",
    properties: ["openFile"],
    filters: [{ name: "bookmarks file", extensions: ["html", "htm"] }],
  });
  if (picked.canceled || !picked.filePaths[0]) return null;
  const stat = fs.statSync(picked.filePaths[0]);
  if (stat.size > 20 * 1024 * 1024) return { added: 0, error: "this file is too big" };
  const result = store.importBookmarks(dataKey(), bookmarksIo.parse(fs.readFileSync(picked.filePaths[0], "utf8")));
  bookmarksChanged();
  return { added: result.added };
});
handle("bookmarks:export", ["fjord"], async () => {
  const picked = await dialog.showSaveDialog(win, { title: "export bookmarks", defaultPath: "fjord-ranger-bookmarks.html", filters: [{ name: "bookmarks file", extensions: ["html"] }] });
  if (picked.canceled || !picked.filePath) return false;
  fs.writeFileSync(picked.filePath, bookmarksIo.serialize(store.getBookmarks(dataKey())));
  return true;
});

// ---------- site information and permissions (active tab) ----------

handle("site:info", ["ui"], () => {
  const tab = tabs?.active;
  if (!tab) return null;
  const origin = permissions.originOf(tab.url);
  const locked = tabs.dataKey === "military" || tab.private;
  return {
    origin,
    host: origin ? new URL(origin).host : "",
    security: tabs.state().tabs.find((t) => t.id === tab.id)?.security ?? "internal",
    privateSession: locked,
    permissions: origin && !locked ? permissions.MANAGED.map((name) => ({ name, state: permissions.get(tabs.dataKey, origin)[name] ?? "ask" })) : [],
  };
});
handle("site:set-permission", ["ui"], (_event, _kind, name, state) => {
  const tab = tabs?.active;
  const origin = tab && permissions.originOf(tab.url);
  if (!origin || tabs.dataKey === "military" || tab.private) return false;
  permissions.set(tabs.dataKey, origin, String(name), ["allow", "block", "ask"].includes(state) ? state : "ask");
  return true;
});

// clear browsing data of the current environment only
handle("data:clear", ["ui", "fjord"], async (_event, _kind, what) => {
  const key = dataKey();
  if (key === "military") return false;
  if (what?.history) {
    store.clearHistory(key);
    hybrid.reindex(key, "history");
    broadcastData("history");
  }
  if (what?.siteData) await clearSession(PARTITIONS[key]).catch(() => {});
  if (what?.permissions) permissions.clear(key);
  return true;
});

// ---------- import from chrome (read-only, bookmarks and history only) ----------

const ENV_KEY = { "blue-waters": "bluewaters", "white-highlands": "whitehighlands" };

handle("chrome:profiles", ["ui", "fjord"], () => {
  try {
    return chromeImport.profiles();
  } catch {
    return [];
  }
});
handle("chrome:import", ["ui", "fjord"], async (_event, _kind, options) => {
  const dir = chromeImport.dirFor(options?.profile);
  const key = ENV_KEY[options?.environment];
  if (!dir) return { ok: false, error: "that chrome profile couldn't be found" };
  if (!key) return { ok: false, error: "choose blue waters or white highlands" };
  // null = not imported (not chosen, or it failed); numbers are what was really added
  const result = { ok: true, bookmarks: null, history: null, historyLimit: chromeImport.MAX_HISTORY, errors: [] };
  if (options.bookmarks) {
    try {
      result.bookmarks = store.importBookmarks(key, chromeImport.readBookmarks(dir)).added;
    } catch {
      result.errors.push("chrome's bookmarks couldn't be read");
    }
  }
  if (options.history) {
    try {
      result.history = store.mergeVisits(key, chromeImport.readHistory(dir));
    } catch (error) {
      result.errors.push(error.message);
    }
  }
  if (result.bookmarks === null && result.history === null) return { ok: false, error: result.errors.join(". ") || "nothing was imported" };
  // imported pages show up in search and suggestions right away
  hybrid.reindex(key, "all");
  broadcastData("bookmarks");
  broadcastData("history");
  return result;
});

// ---------- backup and restore (settings page only) ----------

let pendingRestore = null; // { token, file }: chosen in the system dialog, never a path from a page

handle("backup:create", ["fjord"], async () => {
  if (!win) return null;
  const date = new Date().toISOString().slice(0, 10);
  const picked = await dialog.showSaveDialog(win, {
    title: "save a backup",
    defaultPath: path.join(app.getPath("documents"), `fjord ranger ${date}.fjordbackup`),
    filters: [{ name: "fjord ranger backup", extensions: ["fjordbackup"] }],
  });
  if (picked.canceled || !picked.filePath) return null;
  return backup.create(picked.filePath);
});

handle("backup:choose", ["fjord"], async () => {
  if (!win) return null;
  const picked = await dialog.showOpenDialog(win, {
    title: "restore a backup",
    filters: [{ name: "fjord ranger backup", extensions: ["fjordbackup"] }],
    properties: ["openFile"],
  });
  if (picked.canceled || !picked.filePaths[0]) return null;
  const info = await backup.inspect(picked.filePaths[0]);
  if (!info.ok) return info;
  pendingRestore = { token: require("node:crypto").randomUUID(), file: picked.filePaths[0] };
  return { ...info, token: pendingRestore.token, file: path.basename(picked.filePaths[0]) };
});

handle("backup:restore", ["fjord"], async (_event, _kind, token) => {
  if (locked()) return { ok: false, error: "unlock fjord ranger first" };
  if (!pendingRestore || pendingRestore.token !== token) return { ok: false, error: "choose the backup again" };
  const { file } = pendingRestore;
  pendingRestore = null;
  // let go of everything that holds files open and stop saving tabs, then swap the data
  tabs?.saveNow();
  if (tabs) tabs.frozen = true;
  await library.closeFiles();
  coverage.clear(); // files may be replaced in place
  localIndex.close();
  const result = await backup.restore(file);
  store.dropCache(); // the files underneath were replaced (or put back)
  if (!result.ok) {
    if (tabs) tabs.frozen = false;
    return result;
  }
  // start again with the restored data
  setTimeout(() => {
    app.relaunch();
    app.exit(0);
  }, 600);
  return result;
});

// ---------- downloads ----------

// private downloads are only listed in private tabs (the window gets all and shows what fits its active tab)
const downloadsFor = (isPrivate) => downloads.snapshot().filter((d) => isPrivate || !d.private);
downloads.onChange(() => {
  if (win && !win.isDestroyed()) win.webContents.send("downloads:changed", downloads.snapshot());
  for (const wc of fjordContents()) wc.send("downloads:changed", downloadsFor(Boolean(tabs?.tabFor(wc)?.private)));
});
downloads.setPreferences(() => ({ folder: store.getApp().downloadFolder, ask: Boolean(store.getApp().askDownload) }));
handle("downloads:get", ["ui", "fjord"], (event, kind) => (kind === "ui" ? downloads.snapshot() : downloadsFor(askerIsPrivate(event, kind))));
listen("downloads:cancel", ["ui", "fjord"], (_event, id) => downloads.cancel(String(id)));
listen("downloads:open", ["ui", "fjord"], (_event, id) => downloads.open(String(id)));
listen("downloads:show", ["ui", "fjord"], (_event, id) => downloads.showInFolder(String(id)));
listen("downloads:clear", ["ui", "fjord"], () => downloads.clearFinished());
listen("downloads:pause", ["ui", "fjord"], (_event, id) => downloads.pause(String(id)));
listen("downloads:resume", ["ui", "fjord"], (_event, id) => downloads.resume(String(id)));
listen("downloads:retry", ["ui", "fjord"], (_event, id) => downloads.retry(String(id)));
handle("downloads:folder", ["ui", "fjord"], () => downloads.downloadFolder());
// the folder can only be picked in the system's own dialog, never typed in by a page
handle("downloads:choose-folder", ["ui", "fjord"], async () => {
  if (!win) return null;
  const result = await dialog.showOpenDialog(win, {
    title: "where should downloads go?",
    defaultPath: downloads.downloadFolder(),
    properties: ["openDirectory", "createDirectory"],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  store.updateApp({ downloadFolder: result.filePaths[0] });
  broadcastApp();
  return result.filePaths[0];
});

// ---------- lifecycle ----------

app.whenReady().then(() => {
  atlas.cleanup();
  setupSessions();
  createWindow();
  hybrid.rebuildAll();
  // the 30-minute auto-lock hides every page as soon as it kicks in
  setInterval(syncTabs, LOCK_CHECK_MS);

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("before-quit", () => {
  atlas.shutdown();
  tabs?.saveNow();
  localIndex.close();
});

// memory-only sessions (private, military) are wiped before the app ends
let wiped = false;
app.on("will-quit", (event) => {
  if (wiped) return;
  event.preventDefault();
  wiped = true;
  const done = Promise.all([endPrivateSession(), clearSession("military").catch(() => {})]);
  Promise.race([done, new Promise((resolve) => setTimeout(resolve, 2000))]).finally(() => app.quit());
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
