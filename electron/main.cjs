const { app, BrowserWindow, ipcMain, session, shell } = require("electron");
const path = require("node:path");
const searchService = require("./search/index.cjs");
const searchSettings = require("./settings.cjs");
const offline = require("./offline.cjs");

// websites in military mode and in private tabs run in their own in-memory sessions
// (partition names without "persist:"), so cookies, cache and site data never touch the disk
const MEMORY_PARTITIONS = ["military", "private"];

function setupPrivateSessions() {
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
}

async function clearSession(name) {
  if (!MEMORY_PARTITIONS.includes(name)) return false;
  const ses = session.fromPartition(name);
  await ses.clearStorageData();
  await ses.clearCache();
  await ses.clearAuthCache();
  await ses.clearHostResolverCache();
  return true;
}

const DEV_SERVER_URL = process.env.ELECTRON_START_URL;

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 760,
    minHeight: 480,
    backgroundColor: "#ffffff",
    autoHideMenuBar: true,
    icon: path.join(__dirname, "..", "public", "fjordranger", "logo.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      sandbox: true,
    },
  });

  if (DEV_SERVER_URL) {
    win.loadURL(DEV_SERVER_URL);
  } else {
    win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  win.webContents.on("will-attach-webview", (_event, webPreferences) => {
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    delete webPreferences.preload;
    delete webPreferences.preloadURL;
  });
}

// Search results from SearXNG or the Brave Search API (see electron/search/)
ipcMain.handle("search", (_event, query, options) => searchService.search(query, { cache: options?.cache !== false }));

// search settings live in the main process; the page never sees the brave key
ipcMain.handle("search-settings:get", () => searchSettings.publicSettings());
ipcMain.handle("search-settings:set", (_event, patch) => {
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
ipcMain.handle("search-settings:test", (_event, provider) =>
  searchService.test(["searxng", "brave"].includes(provider) ? provider : undefined).catch(() => ({ ok: false, message: "didn't work" })),
);

ipcMain.handle("session:clear", (_event, name) => clearSession(name).catch(() => false));

// offroad mode: offline pages
ipcMain.handle("offline:list", () => offline.list().catch(() => []));
ipcMain.handle("offline:save", (_event, webContentsId) =>
  offline.save(webContentsId).catch(() => ({ ok: false, error: "could not save this page" })),
);
ipcMain.handle("offline:remove", (_event, id) => offline.remove(String(id)).catch(() => false));

// Live search suggestions from the same source as the results (2 s timeout, max 6, [] on any error).
// Never called from private tabs or military mode (the page checks that before asking).
ipcMain.handle("suggest", (_event, query) => searchService.suggest(query).catch(() => []));

app.whenReady().then(() => {
  setupPrivateSessions();
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
