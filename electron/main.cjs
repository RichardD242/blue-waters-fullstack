const { app, BrowserWindow, ipcMain, shell } = require("electron");
const path = require("node:path");
const { search } = require("./search.cjs");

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
ipcMain.handle("search", (_event, query) => search(query));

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
