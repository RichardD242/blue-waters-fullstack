// Fjord Ranger main process.
//   window ("chrome"): tab bar, toolbar, full-window screens (lock, intro, name, environment picker)
//   tabs:              real Chromium pages (WebContentsView) owned by the TabManager (tabs.cjs)
//   fjord:// pages:    home, search, history, offline, settings, suggestions (protocol.cjs)
//   data:              app.json + per-environment JSON files (store.cjs), military mode in memory

const { app, BrowserWindow, ipcMain, session } = require("electron");
const path = require("node:path");
const searchService = require("./search/index.cjs");
const searchSettings = require("./settings.cjs");
const offline = require("./offline.cjs");
const store = require("./store.cjs");
const { registerFjordScheme, serveFjordOn, isFjordUrl } = require("./protocol.cjs");
const { TabManager, HOME, PARTITIONS } = require("./tabs.cjs");

registerFjordScheme();

const DEV_SERVER_URL = process.env.ELECTRON_START_URL;
const MEMORY_PARTITIONS = ["military", "private"];
const LOCK_CHECK_MS = 5000;

/** @type {BrowserWindow | null} */
let win = null;
/** @type {TabManager | null} */
let tabs = null;
let uiScreen = "fullscreen"; // what the window shows: "browser" or a full-window screen

// ---------- sessions ----------

function setupSessions() {
  for (const name of MEMORY_PARTITIONS) {
    const ses = session.fromPartition(name);
    // no camera, microphone, location, notifications, … for any site
    ses.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    ses.setPermissionCheckHandler(() => false);
    ses.setSpellCheckerEnabled(false);
  }
  // military mode also asks every site not to track (Do Not Track + Global Privacy Control)
  session.fromPartition("military").webRequest.onBeforeSendHeaders((details, callback) => {
    details.requestHeaders["DNT"] = "1";
    details.requestHeaders["Sec-GPC"] = "1";
    callback({ requestHeaders: details.requestHeaders });
  });
  // fjord:// must be served in every session a tab can use
  for (const ses of [session.defaultSession, ...[...Object.values(PARTITIONS), "private"].map((p) => session.fromPartition(p))]) {
    serveFjordOn(ses, DEV_SERVER_URL);
  }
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
    }
  }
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
  if (mod && !input.shift && key === "t") return act(() => (tabs.create({ url: HOME }), focusAddressBar()));
  if (mod && key === "w") return act(() => tabs.close(tabs.activeId));
  if (mod && key === "l") return act(focusAddressBar);
  if ((mod && key === "r") || input.key === "F5") return act(() => tabs.reload());
  if (input.alt && input.key === "ArrowLeft") return act(() => tabs.back());
  if (input.alt && input.key === "ArrowRight") return act(() => tabs.forward());
  if (mod && input.key === "Tab") return act(() => tabs.cycle(input.shift ? -1 : 1));
  if (mod && /^[1-9]$/.test(input.key)) return act(() => tabs.activateIndex(input.key === "9" ? -1 : Number(input.key) - 1));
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
    isOfflineFile: offline.isOfflineFile,
    // clicking into a page closes the address bar's dropdown
    onPageFocus: () => win?.webContents.send("suggestions:dismiss"),
  });

  if (DEV_SERVER_URL) win.loadURL(DEV_SERVER_URL);
  else win.loadFile(path.join(__dirname, "..", "dist", "index.html"));

  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  win.webContents.on("before-input-event", onShortcut);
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

handle("app:set-passcode", ["ui", "fjord"], (_event, _kind, pin) => {
  const ok = store.setPasscode(pin);
  broadcastApp();
  return ok;
});

handle("app:remove-passcode", ["ui", "fjord"], () => {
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
  tabs?.unload();
  for (const name of [...Object.values(PARTITIONS), "private"]) await clearSession(name).catch(() => {});
  for (const page of await offline.list()) await offline.remove(page.id);
  store.clearAll();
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
handle("tabs:save-offline", ["ui"], async () => {
  const wc = tabs?.active?.view?.webContents;
  return offline.save(wc).catch(() => ({ ok: false, error: "could not save this page" }));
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

handle("page:info", ["fjord", "overlay"], (event) => ({
  private: Boolean(tabs?.tabFor(event.sender)?.private),
  military: tabs?.dataKey === "military",
}));

// fjord pages may send their own tab to a website, another fjord page, or a saved offline page
handle("page:navigate", ["fjord"], (event, _kind, url) => {
  if (/^https?:\/\//i.test(url) || isFjordUrl(url) || offline.isOfflineFile(url)) {
    event.sender.loadURL(url).catch(() => {});
    return true;
  }
  return false;
});

// search results from SearXNG or the Brave Search API (see electron/search/); military mode never caches
handle("search", ["fjord"], async (_event, _kind, query, options) => {
  const military = tabs?.dataKey === "military";
  const result = await searchService.search(query, { cache: !military && options?.cache !== false });
  if (result.status === "ok" && !store.getApp().searchWorked) store.updateApp({ searchWorked: true });
  // first run without a search server: the page shows a short "set up search" hint
  if (result.status === "error" && !store.getApp().searchWorked && searchSettings.read().provider === "searxng") {
    return { ...result, setupHint: true };
  }
  return result;
});

// live suggestions: never for private tabs or military mode
handle("suggest", ["ui", "fjord"], (event, kind, query) => {
  if (tabs?.dataKey === "military" || askerIsPrivate(event, kind)) return [];
  return searchService.suggest(query).catch(() => []);
});

// search settings live in the main process; the page never sees the brave key
handle("search-settings:get", ["fjord"], () => searchSettings.publicSettings());
handle("search-settings:set", ["fjord"], (_event, _kind, patch) => {
  const input = patch && typeof patch === "object" ? patch : {};
  if (typeof input.braveKey === "string") {
    const saved = searchSettings.setBraveKey(input.braveKey);
    if (!saved.ok) return saved;
  }
  if (input.removeBraveKey === true) searchSettings.removeBraveKey();
  const { braveKey: _key, removeBraveKey: _remove, ...rest } = input;
  const result = Object.keys(rest).length ? searchSettings.write(rest) : { ok: true };
  if (!result.ok) return result;
  searchService.clearCache();
  return { ok: true, settings: searchSettings.publicSettings() };
});
handle("search-settings:test", ["fjord"], (_event, _kind, provider) =>
  searchService.test(["searxng", "brave"].includes(provider) ? provider : undefined).catch(() => ({ ok: false, message: "didn't work" })),
);

// offroad mode: offline pages
handle("offline:list", ["fjord"], () => offline.list().catch(() => []));
handle("offline:remove", ["fjord"], (_event, _kind, id) => offline.remove(String(id)).catch(() => false));

// history + bookmarks of the current environment (military mode: memory, and no history at all)
const dataKey = () => tabs?.dataKey ?? store.dataKeyFor();

handle("history:get", ["ui", "fjord"], () => store.getHistory(dataKey()));
handle("history:add", ["ui", "fjord"], (event, kind, query) => {
  if (askerIsPrivate(event, kind)) return store.getHistory(dataKey());
  const list = store.addHistory(dataKey(), query);
  broadcastData("history");
  return list;
});
handle("history:clear", ["fjord"], () => {
  store.clearHistory(dataKey());
  broadcastData("history");
  return [];
});
handle("bookmarks:get", ["fjord"], () => store.getBookmarks(dataKey()));
handle("bookmarks:toggle", ["fjord"], (_event, _kind, bookmark) => {
  const list = store.toggleBookmark(dataKey(), bookmark);
  broadcastData("bookmarks");
  return list;
});

// ---------- lifecycle ----------

app.whenReady().then(() => {
  setupSessions();
  createWindow();
  // the 30-minute auto-lock hides every page as soon as it kicks in
  setInterval(syncTabs, LOCK_CHECK_MS);

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("before-quit", () => tabs?.saveNow());

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
