const { app, BrowserWindow, ipcMain, session, shell } = require("electron");
const path = require("node:path");
const { search } = require("./search.cjs");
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

// Search results (free, see search.cjs for the anti-block rules)
ipcMain.handle("search", (_event, query, options) => search(query, { cache: options?.cache !== false }));

ipcMain.handle("session:clear", (_event, name) => clearSession(name).catch(() => false));

// offroad mode: offline pages
ipcMain.handle("offline:list", () => offline.list().catch(() => []));
ipcMain.handle("offline:save", (_event, webContentsId) =>
  offline.save(webContentsId).catch(() => ({ ok: false, error: "could not save this page" })),
);
ipcMain.handle("offline:remove", (_event, id) => offline.remove(String(id)).catch(() => false));

// Live search suggestions from DuckDuckGo's free autocomplete (no key needed).
// Response shape: ["query", ["s1", "s2", ...]]. Any failure or timeout -> [].
const SUGGEST_TIMEOUT_MS = 2000;
const SUGGEST_LIMIT = 6;

ipcMain.handle("suggest", async (_event, query) => {
  try {
    if (typeof query !== "string") return [];
    const trimmed = query.trim().slice(0, 200);
    if (!trimmed) return [];

    const url = `https://ac.duckduckgo.com/ac/?q=${encodeURIComponent(trimmed)}&type=list&kl=at-de`;
    const response = await fetch(url, { signal: AbortSignal.timeout(SUGGEST_TIMEOUT_MS) });
    if (!response.ok) return [];

    const data = await response.json();
    if (!Array.isArray(data) || !Array.isArray(data[1])) return [];
    return data[1].filter((item) => typeof item === "string").slice(0, SUGGEST_LIMIT);
  } catch {
    return [];
  }
});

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
