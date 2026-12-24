// TabManager: the main process owns the tabs, like a Chromium-based browser.
// Every tab is a real Chromium page (WebContentsView). Only the active one is attached to the
// window (over the page area); the others stay alive in the background, so switching never reloads.
// The window UI only draws the tab bar + toolbar and gets "tabs:state" pushed on every change.

const { WebContentsView, session, shell } = require("electron");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const store = require("./store.cjs");
const { serveFjordOn, isFjordUrl } = require("./protocol.cjs");

const HOME = "fjord://home";
const PRELOAD_FJORD = path.join(__dirname, "preload-fjord.cjs");
const PARTITIONS = {
  bluewaters: "persist:bluewaters",
  whitehighlands: "persist:whitehighlands",
  offroad: "persist:offroad",
  military: "military",
};
const EXTERNAL_SCHEMES = ["mailto:", "tel:", "sms:"];
const SAVE_DELAY_MS = 400;

const isWebUrl = (url) => /^https?:\/\//i.test(String(url));
/** what the site information button shows */
function securityOf(url, error) {
  if (/^fjord:/i.test(url)) return "internal";
  if (/^file:/i.test(url)) return "file";
  if (error) return "error";
  if (/^https:/i.test(url)) return "secure"; // chromium refuses pages with bad certificates
  if (/^http:/i.test(url)) return "insecure";
  return "internal";
}

const originOf = (url) => {
  try {
    return new URL(url).origin;
  } catch {
    return "";
  }
};

class TabManager {
  /**
   * @param {Electron.BrowserWindow} win
   * @param {{
   *   devServerUrl?: string,
   *   onShortcut: (event: Electron.Event, input: Electron.Input) => void,
   *   onPageFocus: () => void,
   *   isOfflineFile: (url: string) => boolean,
   *   describeOffline: (url: string) => object | null,
   *   onVisit: (tab: object, url: string) => void,
   *   onTitle: (tab: object, url: string, title: string) => void,
   *   onLastPrivateClosed: () => void,
   * }} options
   */
  constructor(win, options) {
    this.win = win;
    this.options = options;
    this.tabs = [];
    this.activeId = null;
    this.bounds = null;
    this.visible = false;
    this.dataKey = null; // bluewaters | whitehighlands | offroad | military
    this.saveTimer = null;
    this.overlay = null;
    this.overlayVisible = false;
    this.overlayData = null;
    this.overlayRect = null;
    this.overlayHeight = 0;
    this.closed = []; // recently closed tabs, for "reopen closed tab"
  }

  // ---------- sessions ----------

  partitionFor(isPrivate) {
    if (this.dataKey === "military") return "military";
    return isPrivate ? "private" : PARTITIONS[this.dataKey];
  }

  get military() {
    return this.dataKey === "military";
  }

  // ---------- environment / mode switching ----------

  /** load the tabs of an environment (bluewaters, whitehighlands, offroad) or a fresh military set */
  load(dataKey) {
    if (this.dataKey === dataKey) return;
    this.unload();
    this.dataKey = dataKey;
    const saved = dataKey === "military" ? null : store.readData(dataKey, "tabs", null);
    const list = Array.isArray(saved?.tabs) ? saved.tabs.filter((t) => isWebUrl(t.url) || isFjordUrl(t.url) || this.options.isOfflineFile(t.url)) : [];
    if (list.length === 0) {
      this.create({ url: HOME });
      return;
    }
    // restored tabs load lazily: no page until a tab is shown for the first time
    for (const t of list) this.create({ url: t.url, title: t.title, activate: false, lazy: true });
    const active = this.tabs[Math.min(Math.max(Number(saved.active) || 0, 0), this.tabs.length - 1)];
    this.activate(active.id);
  }

  /** save the tabs, then destroy every page */
  unload() {
    this.saveNow();
    this.hideOverlay();
    for (const tab of this.tabs) this.destroyView(tab);
    this.tabs = [];
    this.activeId = null;
    this.dataKey = null;
    this.closed = [];
    this.push();
  }

  // ---------- tabs ----------

  create({ url = HOME, private: isPrivate = false, activate = true, lazy = false, title = "", afterId = null } = {}) {
    if (!this.dataKey) return null;
    const priv = Boolean(isPrivate) && !this.military;
    const tab = {
      id: randomUUID(),
      private: priv,
      partition: this.partitionFor(priv),
      view: null,
      url,
      title,
      favicon: null,
      loading: false,
      error: null, // { code, description, url } when the page couldn't load
      crashed: false,
    };
    const index = afterId ? this.tabs.findIndex((t) => t.id === afterId) : -1;
    if (index >= 0) this.tabs.splice(index + 1, 0, tab);
    else this.tabs.push(tab);
    if (!lazy) this.ensureView(tab);
    if (activate) this.activate(tab.id);
    else this.push();
    this.scheduleSave();
    return tab;
  }

  ensureView(tab) {
    if (tab.view) return tab.view;
    const ses = session.fromPartition(tab.partition);
    serveFjordOn(ses, this.options.devServerUrl);

    // websites get no node, no privileges: sandboxed, isolated. The fjord preload only exposes
    // anything on fjord:// pages, and every fjord IPC handler checks the sender's address.
    const view = new WebContentsView({
      webPreferences: {
        partition: tab.partition,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        preload: PRELOAD_FJORD,
        spellcheck: false,
      },
    });
    tab.view = view;
    this.wire(tab);
    view.webContents.loadURL(tab.url).catch(() => {});
    return view;
  }

  wire(tab) {
    const wc = tab.view.webContents;
    const changed = () => this.push();

    wc.on("did-start-loading", () => {
      tab.loading = true;
      changed();
    });
    wc.on("did-stop-loading", () => {
      tab.loading = false;
      changed();
    });
    wc.on("page-title-updated", (_event, title) => {
      tab.title = title;
      changed();
      this.scheduleSave();
      if (!tab.private && !this.military) this.options.onTitle(tab, wc.getURL(), title);
    });
    wc.on("page-favicon-updated", (_event, favicons) => {
      // military mode: no favicons at all
      tab.favicon = this.military ? null : favicons.find((f) => /^(https?|data):/i.test(f)) ?? null;
      changed();
    });
    wc.on("did-navigate", (_event, url) => {
      // keep the icon when the page reloads itself on the same site (chromium doesn't resend an unchanged icon)
      if (originOf(url) !== originOf(tab.url)) tab.favicon = null;
      tab.url = url;
      changed();
      this.scheduleSave();
      if (!tab.private && !this.military && isWebUrl(url)) this.options.onVisit(tab, url);
    });
    // a new page starts: forget the old error / crash
    wc.on("did-start-navigation", (details) => {
      if (!details.isMainFrame || details.isSameDocument) return;
      if (tab.error || tab.crashed) {
        tab.error = null;
        tab.crashed = false;
        this.layout();
        changed();
      }
    });
    // the page couldn't load: the window shows a proper error screen (the address stays the real one)
    wc.on("did-fail-load", (_event, code, description, url, isMainFrame) => {
      if (!isMainFrame || code === -3) return; // -3 = aborted (stopped, or replaced by another navigation)
      tab.error = { code, description, url };
      tab.url = url || tab.url;
      try {
        tab.title = new URL(tab.url).hostname;
      } catch {}
      tab.favicon = null;
      tab.loading = false;
      this.layout();
      changed();
    });
    wc.on("did-navigate-in-page", (_event, url, isMainFrame) => {
      if (!isMainFrame) return;
      tab.url = url;
      changed();
      this.scheduleSave();
    });
    wc.on("render-process-gone", (_event, details) => {
      tab.loading = false;
      if (details?.reason !== "clean-exit") tab.crashed = true;
      this.layout();
      changed();
    });
    wc.on("focus", () => this.options.onPageFocus());

    // target=_blank, window.open, ctrl/middle-click: a new tab in the same session, never a popup window
    wc.setWindowOpenHandler(({ url, disposition }) => {
      const fromFjord = isFjordUrl(wc.getURL());
      if (isWebUrl(url) || (isFjordUrl(url) && fromFjord)) {
        this.create({ url, private: tab.private, activate: disposition !== "background-tab", afterId: tab.id });
      } else {
        this.openExternal(url);
      }
      return { action: "deny" };
    });

    // websites can't open fjord:// pages or local files; other schemes (mailto:, …) go to the system
    wc.on("will-navigate", (event, legacyUrl) => {
      const url = event.url ?? legacyUrl;
      if (isWebUrl(url)) return;
      if (isFjordUrl(url)) {
        if (!isFjordUrl(wc.getURL())) event.preventDefault();
        return;
      }
      event.preventDefault();
      this.openExternal(url);
    });

    wc.on("before-input-event", (event, input) => this.options.onShortcut(event, input));
  }

  /** only well-known external schemes, and only from a navigation the page made (a click on a mailto: link) */
  openExternal(url) {
    const lower = String(url).toLowerCase();
    if (EXTERNAL_SCHEMES.some((scheme) => lower.startsWith(scheme))) shell.openExternal(url).catch(() => {});
  }

  destroyView(tab) {
    if (!tab.view) return;
    this.detach(tab.view);
    if (!tab.view.webContents.isDestroyed()) tab.view.webContents.close();
    tab.view = null;
  }

  close(id) {
    const index = this.tabs.findIndex((t) => t.id === id);
    if (index < 0) return;
    const [tab] = this.tabs.splice(index, 1);
    const lastPrivate = tab.private && !this.tabs.some((t) => t.private);
    if (!tab.private && !this.military && tab.url) {
      this.closed = [{ url: tab.url, title: tab.title }, ...this.closed].slice(0, 25);
    }
    this.destroyView(tab);
    // the last private tab is gone: wipe the private session
    if (lastPrivate) this.options.onLastPrivateClosed();
    if (this.tabs.length === 0) {
      this.create({ url: HOME });
      return;
    }
    if (this.activeId === id) {
      this.activate(this.tabs[Math.min(index, this.tabs.length - 1)].id);
    } else {
      this.push();
    }
    this.scheduleSave();
  }

  /** ctrl+shift+t */
  reopenClosed() {
    const last = this.closed.shift();
    if (last) this.create({ url: last.url, title: last.title });
  }

  activate(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    this.activeId = id;
    this.ensureView(tab);
    this.layout();
    this.push();
    this.scheduleSave();
  }

  activateIndex(index) {
    const tab = index === -1 ? this.tabs[this.tabs.length - 1] : this.tabs[index];
    if (tab) this.activate(tab.id);
  }

  cycle(delta) {
    if (this.tabs.length < 2) return;
    const index = this.tabs.findIndex((t) => t.id === this.activeId);
    this.activate(this.tabs[(index + delta + this.tabs.length) % this.tabs.length].id);
  }

  get active() {
    return this.tabs.find((t) => t.id === this.activeId) ?? null;
  }

  tabFor(webContents) {
    return this.tabs.find((t) => t.view && t.view.webContents === webContents) ?? null;
  }

  // ---------- navigation (active tab) ----------

  navigate(url) {
    const tab = this.active;
    if (!tab) return;
    tab.url = url;
    if (!tab.view) this.ensureView(tab);
    else tab.view.webContents.loadURL(url).catch(() => {});
    this.push();
  }

  back() {
    const history = this.active?.view?.webContents.navigationHistory;
    if (history?.canGoBack()) history.goBack();
  }

  forward() {
    const history = this.active?.view?.webContents.navigationHistory;
    if (history?.canGoForward()) history.goForward();
  }

  reload() {
    const tab = this.active;
    if (!tab?.view) return;
    if (tab.error && tab.error.url) {
      tab.view.webContents.loadURL(tab.error.url).catch(() => {});
      return;
    }
    tab.view.webContents.reload();
  }

  stop() {
    this.active?.view?.webContents.stop();
  }

  // ---------- layout ----------

  setBounds(rect) {
    if (!rect) return;
    const round = (n) => Math.max(0, Math.round(Number(n) || 0));
    this.bounds = { x: round(rect.x), y: round(rect.y), width: round(rect.width), height: round(rect.height) };
    this.layout();
  }

  /** false while the lock screen / welcome / environment picker shows: no website may be visible */
  setVisible(visible) {
    this.visible = Boolean(visible);
    if (!this.visible) this.hideOverlay();
    this.layout();
  }

  attached(view) {
    return this.win.contentView.children.includes(view);
  }

  detach(view) {
    if (view && this.attached(view)) this.win.contentView.removeChildView(view);
  }

  layout() {
    if (this.win.isDestroyed()) return;
    for (const tab of this.tabs) {
      if (!tab.view) continue;
      const show = this.visible && this.bounds && tab.id === this.activeId && !tab.error && !tab.crashed;
      if (show) {
        if (!this.attached(tab.view)) this.win.contentView.addChildView(tab.view);
        tab.view.setBounds(this.bounds);
      } else {
        this.detach(tab.view);
      }
    }
    // the suggestion overlay always stays on top
    if (this.overlayVisible && this.overlay) {
      this.detach(this.overlay);
      this.win.contentView.addChildView(this.overlay);
    }
  }

  // ---------- state for the window UI ----------

  state() {
    return {
      activeId: this.activeId,
      canReopen: this.closed.length > 0,
      tabs: this.tabs.map((t) => {
        const history = t.view?.webContents.navigationHistory;
        return {
          id: t.id,
          url: t.url,
          title: t.title,
          favicon: t.favicon,
          loading: t.loading,
          canGoBack: Boolean(history?.canGoBack()),
          canGoForward: Boolean(history?.canGoForward()),
          private: t.private,
          error: t.error,
          crashed: t.crashed,
          offline: this.options.describeOffline(t.url),
          security: securityOf(t.url, t.error),
        };
      }),
    };
  }

  push() {
    if (!this.win.isDestroyed()) this.win.webContents.send("tabs:state", this.state());
  }

  // ---------- session restore (never military mode or private tabs) ----------

  scheduleSave() {
    if (!this.dataKey || this.military) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveNow(), SAVE_DELAY_MS);
  }

  saveNow() {
    clearTimeout(this.saveTimer);
    if (!this.dataKey || this.military) return;
    const kept = this.tabs.filter((t) => !t.private && t.url);
    const active = Math.max(0, kept.findIndex((t) => t.id === this.activeId));
    store.writeData(this.dataKey, "tabs", { tabs: kept.map((t) => ({ url: t.url, title: t.title })), active });
  }

  // ---------- suggestion overlay (drawn above the page, which covers the window's html) ----------

  ensureOverlay() {
    if (this.overlay) return this.overlay;
    serveFjordOn(session.defaultSession, this.options.devServerUrl);
    const overlay = new WebContentsView({
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, preload: PRELOAD_FJORD },
    });
    overlay.setBackgroundColor("#00000000");
    overlay.webContents.on("did-finish-load", () => this.sendOverlayData());
    overlay.webContents.on("before-input-event", (event, input) => this.options.onShortcut(event, input));
    overlay.webContents.loadURL("fjord://suggestions").catch(() => {});
    this.overlay = overlay;
    return overlay;
  }

  sendOverlayData() {
    if (this.overlay && this.overlayData) this.overlay.webContents.send("suggestions:data", this.overlayData);
  }

  /** data: { items, highlighted, themeClass, dark }, rect: where the dropdown goes (window coordinates) */
  showOverlay(data, rect) {
    if (!this.visible) return;
    this.overlayData = data;
    this.overlayRect = rect;
    this.ensureOverlay();
    this.sendOverlayData();
    this.overlayVisible = true;
    this.placeOverlay();
    this.layout();
  }

  sizeOverlay(height) {
    this.overlayHeight = Math.max(0, Math.round(Number(height) || 0));
    this.placeOverlay();
  }

  placeOverlay() {
    if (!this.overlay || !this.overlayRect) return;
    const { x, y, width } = this.overlayRect;
    // never past the bottom of the window: the list scrolls inside instead
    const room = Math.max(80, this.win.getContentBounds().height - Math.round(y) - 8);
    const height = Math.min(this.overlayHeight || 320, room);
    this.overlay.setBounds({ x: Math.round(x), y: Math.round(y), width: Math.round(width), height });
  }

  hideOverlay() {
    this.overlayVisible = false;
    if (this.overlay) this.detach(this.overlay);
  }
}

module.exports = { TabManager, HOME, PARTITIONS };
