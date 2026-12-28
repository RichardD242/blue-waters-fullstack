// TabManager: the main process owns the tabs, like a Chromium-based browser.
// Every tab is a real Chromium page (WebContentsView). Only the active one is attached to the
// window (over the page area); the others stay alive in the background, so switching never reloads.
// The window UI only draws the tab bar + toolbar and gets "tabs:state" pushed on every change.

const { WebContentsView, Menu, clipboard, net, session, shell } = require("electron");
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
// chromium's zoom steps
const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];
// background tabs nobody looked at for this long give their memory back (they reload when shown)
const DISCARD_AFTER_MS = 30 * 60 * 1000;
const DISCARD_CHECK_MS = 60 * 1000;

const isWebUrl = (url) => /^https?:\/\//i.test(String(url));
// the website can't be reached (no connection, no such host, refused, too slow, broken off, dead proxy)
const UNREACHABLE = new Set([-7, -21, -100, -101, -102, -105, -106, -109, -118, -130, -137]);
const MAX_TRIP_TABS = 20;
/** what the site information button shows */
function securityOf(url, error, mixed) {
  if (/^fjord:/i.test(url)) return "internal";
  if (/^file:/i.test(url)) return "file";
  if (error) return "error";
  if (/^https:/i.test(url)) {
    // chromium refuses pages with bad certificates; parts of the page loaded without encryption
    // (pictures, media, frames over http) make it only partly secure
    return mixed ? "mixed" : "secure";
  }
  if (/^http:/i.test(url)) return "insecure";
  return "internal";
}

// back/forward history kept across restarts: addresses and titles only, at most this many per tab
const MAX_SAVED_HISTORY = 30;
const restorable = (url) => isWebUrl(url) || isFjordUrl(url);

/** the part of a tab's history that goes into tabs.json (never private tabs: they aren't saved) */
function historyToSave(tab) {
  let entries;
  let index;
  try {
    const nav = tab.view?.webContents.navigationHistory;
    if (nav && tab.viewKind === "web") {
      entries = nav.getAllEntries();
      index = nav.getActiveIndex();
    } else if (tab.history) {
      ({ entries, index } = tab.history);
    }
  } catch {
    return {};
  }
  if (!Array.isArray(entries) || entries.length < 2) return {};
  const start = Math.max(0, Math.min(index, entries.length - 1) - MAX_SAVED_HISTORY + 1);
  const slice = entries.slice(start, start + MAX_SAVED_HISTORY);
  if (!slice.every((e) => restorable(e.url))) return {};
  return { history: slice.map((e) => ({ url: String(e.url).slice(0, 2000), title: String(e.title ?? "").slice(0, 300) })), historyIndex: index - start };
}

/** a saved history, only if it is well formed and ends where the tab is */
function savedHistory(t) {
  const list = Array.isArray(t.history) ? t.history.filter((e) => e && restorable(e.url)) : [];
  const index = Number(t.historyIndex);
  if (list.length < 2 || list.length !== t.history.length || !Number.isInteger(index) || index < 0 || index >= list.length) return null;
  if (list[index].url !== t.url) return null;
  return { entries: list.map((e) => ({ url: e.url, title: String(e.title ?? "") })), index };
}

const hostOf = (url) => {
  try {
    return isWebUrl(url) ? new URL(url).host : "";
  } catch {
    return "";
  }
};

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
   *   onFound: (result: object) => void,
   *   onSearch: (text: string, tab: object) => void,
   *   onSaveOffline: (tab: object) => void,
   *   hasDownloads: (webContents: Electron.WebContents) => boolean,
   *   privatePartition: () => string,
   *   offlinePartition: () => string,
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
    this.zoomMemory = new Map(); // private tabs and military mode: zoom only until they close
    this.finding = null; // { id, text } while the find bar is open
    this.discardTimer = setInterval(() => this.discardInactive(), DISCARD_CHECK_MS);
    this.discardTimer.unref?.();
  }

  // ---------- sessions ----------

  partitionFor(isPrivate) {
    if (this.dataKey === "military") return "military";
    // every private session has its own partition name: ending one can never touch the next
    return isPrivate ? this.options.privatePartition() : PARTITIONS[this.dataKey];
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
    for (const t of list) {
      const tab = this.create({ url: t.url, title: t.title, activate: false, lazy: true, pinned: Boolean(t.pinned), trip: typeof t.trip === "string" ? t.trip : null });
      tab.history = savedHistory(t);
    }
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

  create({ url = HOME, private: isPrivate = false, activate = true, lazy = false, title = "", afterId = null, pinned = false, trip = null } = {}) {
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
      pinned: Boolean(pinned) && !priv,
      audible: false,
      muted: false,
      zoom: 1,
      status: 0, // the website's answer (200, 404, …)
      trip, // opened from this trip pack: prefers the saved copy when the website can't be reached
      typed: false, // something was typed into this page: never discard it
      lastActive: Date.now(),
    };
    const index = afterId ? this.tabs.findIndex((t) => t.id === afterId) : -1;
    if (tab.pinned) this.tabs.splice(this.pinnedCount(), 0, tab);
    else if (index >= 0) this.tabs.splice(Math.max(index + 1, this.pinnedCount()), 0, tab);
    else this.tabs.push(tab);
    if (!lazy) this.ensureView(tab);
    if (activate) this.activate(tab.id);
    else this.push();
    this.scheduleSave();
    return tab;
  }

  /**
   * what kind of page a url needs:
   *  "web"     websites and fjord pages, in the environment's (or private) session
   *  "offline" a saved library file, in its own session with no network at all; scripts are off
   *            except for pdfs (chromium's pdf viewer needs them, the pdf itself can't run any)
   */
  viewKindFor(url) {
    if (!this.options.isOfflineFile(url)) return "web";
    return /\.pdf$/i.test(new URL(url).pathname) ? "offline-pdf" : "offline";
  }

  ensureView(tab) {
    if (tab.view) return tab.view;
    // a trip's page, opened for the first time without a connection: its saved copy
    if (tab.trip && isWebUrl(tab.url) && !net.isOnline()) {
      const copy = this.options.savedCopy(tab.url);
      if (copy) {
        tab.url = copy.fileUrl;
        tab.history = null;
      }
    }
    const kind = this.viewKindFor(tab.url);
    const offline = kind !== "web";
    tab.viewKind = kind;
    tab.partition = offline ? this.options.offlinePartition() : this.partitionFor(tab.private);
    const ses = session.fromPartition(tab.partition);
    if (!offline) serveFjordOn(ses, this.options.devServerUrl);

    // websites get no node, no privileges: sandboxed, isolated. The fjord preload only exposes
    // anything on fjord:// pages, and every fjord IPC handler checks the sender's address.
    // saved files get no preload at all.
    const view = new WebContentsView({
      webPreferences: {
        partition: tab.partition,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        ...(offline ? { javascript: kind === "offline-pdf", webgl: false, plugins: kind === "offline-pdf" } : { preload: PRELOAD_FJORD }),
        spellcheck: false,
      },
    });
    tab.view = view;
    tab.discarded = false;
    tab.typed = false;
    if (tab.muted) view.webContents.setAudioMuted(true);
    this.wire(tab);
    // a tab that slept or comes back after a restart gets its back/forward history again
    const history = tab.history && !offline ? tab.history : null;
    tab.history = null;
    if (history) view.webContents.navigationHistory.restore(history).catch(() => {});
    else view.webContents.loadURL(tab.url).catch(() => {});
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
      // a page without a title never sends one: don't leave the previous page's name on it
      if (!tab.error && isWebUrl(wc.getURL())) tab.title = wc.getTitle() || tab.title;
      changed();
    });
    wc.on("page-title-updated", (_event, title) => {
      tab.title = title;
      changed();
      this.scheduleSave();
      if (!tab.private && !this.military) this.options.onTitle(tab, wc.getURL(), title);
    });
    wc.on("page-favicon-updated", (_event, favicons) => {
      // military mode and private tabs: no favicons kept at all
      tab.favicon = this.military || tab.private ? null : favicons.find((f) => /^(https?|data):/i.test(f)) ?? null;
      changed();
    });
    wc.on("did-navigate", (_event, url, status) => {
      tab.status = status;
      // keep the icon when the page reloads itself on the same site (chromium doesn't resend an unchanged icon)
      if (originOf(url) !== originOf(tab.url)) tab.favicon = null;
      tab.url = url;
      tab.typed = false;
      this.applyZoom(tab);
      changed();
      this.scheduleSave();
      if (!tab.private && !this.military && isWebUrl(url)) this.options.onVisit(tab, url);
    });
    // a new page starts: forget the old error / crash
    wc.on("did-start-navigation", (details) => {
      if (!details.isMainFrame || details.isSameDocument) return;
      if (tab.mixed) {
        tab.mixed = false;
        changed();
      }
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
      // a trip's website can't be reached: show its saved copy (the bar above it says so)
      const copy = tab.trip && UNREACHABLE.has(code) ? this.options.savedCopy(url || tab.url) : null;
      if (copy) {
        setImmediate(() => this.tabs.includes(tab) && this.navigateTab(tab, copy.fileUrl));
        return;
      }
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

    // sound: the tab bar shows a speaker you can click to mute
    wc.on("audio-state-changed", (event) => {
      tab.audible = Boolean(event?.audible ?? wc.isCurrentlyAudible());
      changed();
    });

    // ctrl + mouse wheel / pinch: chromium only reports it, the browser decides
    wc.on("zoom-changed", (_event, direction) => {
      if (tab.view) this.zoomTab(tab, direction === "in" ? 1 : -1);
    });

    // find on page: the window's find bar shows "3 of 12"
    wc.on("found-in-page", (_event, result) => {
      if (this.finding?.id !== tab.id) return;
      this.options.onFound({ matches: result.matches, active: result.activeMatchOrdinal, final: result.finalUpdate });
    });

    wc.on("context-menu", (_event, params) => this.contextMenu(tab, params));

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
      // a link inside a saved page: the website opens in a normal page, never in the offline viewer
      if (tab.viewKind !== "web") {
        event.preventDefault();
        if (isWebUrl(url)) setImmediate(() => this.navigateTab(tab, url));
        return;
      }
      if (isWebUrl(url)) return;
      if (isFjordUrl(url)) {
        if (!isFjordUrl(wc.getURL())) event.preventDefault();
        return;
      }
      event.preventDefault();
      this.openExternal(url);
    });
    // a server redirect comes from a website even while the tab still shows a fjord page (typed
    // address, link from the home page): it may only lead to another website, never to fjord://
    wc.on("will-redirect", (event, legacyUrl) => {
      if (!isWebUrl(event.url ?? legacyUrl)) event.preventDefault();
    });

    wc.on("before-input-event", (event, input) => {
      if (input.type === "keyDown" && !input.control && !input.meta && (input.key.length === 1 || input.key === "Backspace")) tab.typed = true;
      this.options.onShortcut(event, input);
    });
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
    if (this.finding?.id === id) this.finding = null;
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

  /** one of fjord ranger's own pages: the tab that already shows it, or a new one next to the active tab */
  showPage(url) {
    const plain = (u) => u.replace(/^(fjord:\/\/[a-z]+)\/(?=$|[?#])/i, "$1");
    const open = this.tabs.find((t) => !t.private && plain(t.url) === plain(url));
    if (open) this.activate(open.id);
    else this.create({ url, afterId: this.activeId });
  }

  /**
   * a trip's saved pages as tabs next to the one that asks: the websites when there's a connection,
   * the saved copies when there isn't. nothing loads until a tab is looked at, and what's open
   * already isn't opened twice. pages: [{ item, live }], map: a fjord://maps address or null
   */
  openTrip(from, packId, pages, map) {
    const plain = (u) => (isWebUrl(u) ? this.options.pageKey(u) : u.replace(/^(fjord:\/\/[a-z]+)\/(?=$|[?#])/i, "$1"));
    const has = (...urls) => this.tabs.some((t) => t.private === from.private && urls.some((u) => u && plain(t.url) === plain(u)));
    let after = from.id;
    let opened = 0;
    let already = 0;
    const add = (url, title) => {
      const tab = this.create({ url, title, private: from.private, activate: false, lazy: true, afterId: after, trip: packId });
      if (tab) {
        after = tab.id;
        opened++;
      }
    };
    if (map) has(map) ? already++ : add(map, "maps");
    let left = 0;
    for (const { item, live } of pages) {
      if (has(item.fileUrl, live)) already++;
      else if (opened >= MAX_TRIP_TABS) left++;
      else add(live || item.fileUrl, item.title);
    }
    return { opened, already, left };
  }

  /** ctrl+shift+t */
  reopenClosed() {
    const last = this.closed.shift();
    if (last) this.create({ url: last.url, title: last.title });
  }

  activate(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    const previous = this.active;
    if (previous) previous.lastActive = Date.now();
    if (previous && previous.id !== id) this.stopFind();
    tab.lastActive = Date.now();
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
    if (this.active) this.navigateTab(this.active, url);
  }

  /** load a url in a tab; switching between websites and saved files swaps the page for the right kind */
  navigateTab(tab, url) {
    if (!tab) return;
    const previous = tab.url;
    tab.url = url;
    tab.error = null;
    tab.crashed = false;
    if (tab.view && this.viewKindFor(url) !== tab.viewKind) {
      // a new page has no history of its own: "back" returns to where this tab was
      tab.backUrl = previous;
      tab.mixed = false;
      tab.favicon = null;
      this.destroyView(tab);
    }
    if (!tab.view) {
      this.ensureView(tab);
      this.layout();
    } else tab.view.webContents.loadURL(url).catch(() => {});
    this.push();
  }

  back() {
    const tab = this.active;
    const history = tab?.view?.webContents.navigationHistory;
    if (history?.canGoBack()) history.goBack();
    else if (tab?.backUrl) {
      const url = tab.backUrl;
      tab.backUrl = null;
      this.navigateTab(tab, url);
      tab.backUrl = null;
    }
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

  // ---------- arranging tabs ----------

  pinnedCount() {
    return this.tabs.filter((t) => t.pinned).length;
  }

  find(id) {
    return this.tabs.find((t) => t.id === id) ?? null;
  }

  /** drag and drop in the tab bar: pinned tabs stay in front of the others */
  move(id, toIndex) {
    const from = this.tabs.findIndex((t) => t.id === id);
    if (from < 0) return;
    const [tab] = this.tabs.splice(from, 1);
    const pinned = this.pinnedCount();
    const lo = tab.pinned ? 0 : pinned;
    const hi = tab.pinned ? pinned : this.tabs.length;
    const index = Math.min(Math.max(Math.round(Number(toIndex) || 0), lo), hi);
    this.tabs.splice(index, 0, tab);
    this.push();
    this.scheduleSave();
  }

  setPinned(id, pinned) {
    const tab = this.find(id);
    if (!tab || tab.private || tab.pinned === Boolean(pinned)) return;
    this.tabs.splice(this.tabs.indexOf(tab), 1);
    tab.pinned = Boolean(pinned);
    // pinned: after the other pinned ones; unpinned: first of the others
    this.tabs.splice(this.pinnedCount(), 0, tab);
    this.push();
    this.scheduleSave();
  }

  duplicate(id) {
    const tab = this.find(id);
    if (tab) this.create({ url: tab.url, title: tab.title, private: tab.private, afterId: tab.id });
  }

  /** every other tab, pinned ones stay */
  closeOthers(id) {
    for (const tab of [...this.tabs]) if (tab.id !== id && !tab.pinned) this.close(tab.id);
    this.activate(id);
  }

  closeToTheRight(id) {
    const index = this.tabs.findIndex((t) => t.id === id);
    if (index < 0) return;
    for (const tab of this.tabs.slice(index + 1)) if (!tab.pinned) this.close(tab.id);
  }

  setMuted(id, muted) {
    const tab = this.find(id);
    if (!tab) return;
    tab.muted = Boolean(muted);
    tab.view?.webContents.setAudioMuted(tab.muted);
    this.push();
  }

  reloadTab(id) {
    const tab = this.find(id);
    if (!tab) return;
    if (!tab.view) this.ensureView(tab);
    else tab.view.webContents.reload();
  }

  /** right click on a tab */
  tabMenu(id) {
    const tab = this.find(id);
    if (!tab || this.win.isDestroyed()) return;
    const index = this.tabs.indexOf(tab);
    const template = [
      { label: "new tab to the right", click: () => this.create({ url: HOME, private: tab.private, afterId: tab.id }) },
      { type: "separator" },
      { label: "reload", click: () => this.reloadTab(id) },
      { label: "duplicate", click: () => this.duplicate(id) },
      ...(tab.private ? [] : [{ label: tab.pinned ? "unpin" : "pin", click: () => this.setPinned(id, !tab.pinned) }]),
      { label: tab.muted ? "unmute site" : "mute site", click: () => this.setMuted(id, !tab.muted) },
      { type: "separator" },
      { label: "close", accelerator: "CmdOrCtrl+W", click: () => this.close(id) },
      { label: "close other tabs", enabled: this.tabs.some((t) => t.id !== id && !t.pinned), click: () => this.closeOthers(id) },
      { label: "close tabs to the right", enabled: this.tabs.slice(index + 1).some((t) => !t.pinned), click: () => this.closeToTheRight(id) },
      { type: "separator" },
      { label: "reopen closed tab", accelerator: "CmdOrCtrl+Shift+T", enabled: this.closed.length > 0, click: () => this.reopenClosed() },
    ];
    Menu.buildFromTemplate(template).popup({ window: this.win });
  }

  // ---------- right click on a page ----------

  contextMenu(tab, params) {
    const wc = tab.view?.webContents;
    if (!wc || this.win.isDestroyed()) return;
    const fjord = isFjordUrl(wc.getURL());
    const link = params.linkURL;
    const selection = String(params.selectionText ?? "").trim();
    const flags = params.editFlags ?? {};
    const groups = [];

    if (isWebUrl(link)) {
      groups.push([
        { label: "open link in new tab", click: () => this.create({ url: link, private: tab.private, activate: false, afterId: tab.id }) },
        ...(this.military || tab.private ? [] : [{ label: "open link in private tab", click: () => this.create({ url: link, private: true, afterId: tab.id }) }]),
        { label: "copy link address", click: () => clipboard.writeText(link) },
      ]);
    } else if (/^mailto:/i.test(link ?? "")) {
      groups.push([{ label: "copy email address", click: () => clipboard.writeText(decodeURIComponent(link.replace(/^mailto:/i, "").split("?")[0])) }]);
    }

    if (params.mediaType === "image" && params.srcURL) {
      const src = params.srcURL;
      groups.push([
        ...(isWebUrl(src) ? [{ label: "open image in new tab", click: () => this.create({ url: src, private: tab.private, activate: false, afterId: tab.id }) }] : []),
        ...(fjord ? [] : [{ label: "save image as…", click: () => wc.downloadURL(src) }]),
        { label: "copy image", click: () => wc.copyImageAt(params.x, params.y) },
        ...(isWebUrl(src) ? [{ label: "copy image address", click: () => clipboard.writeText(src) }] : []),
      ]);
    }

    if (params.isEditable) {
      groups.push([
        { label: "undo", enabled: Boolean(flags.canUndo), click: () => wc.undo() },
        { label: "redo", enabled: Boolean(flags.canRedo), click: () => wc.redo() },
      ]);
      groups.push([
        { label: "cut", enabled: Boolean(flags.canCut), click: () => wc.cut() },
        { label: "copy", enabled: Boolean(flags.canCopy), click: () => wc.copy() },
        { label: "paste", enabled: Boolean(flags.canPaste), click: () => wc.paste() },
        { label: "paste as plain text", enabled: Boolean(flags.canPaste), click: () => wc.pasteAndMatchStyle() },
        { label: "select all", enabled: Boolean(flags.canSelectAll), click: () => wc.selectAll() },
      ]);
    } else if (selection) {
      const short = selection.length > 32 ? `${selection.slice(0, 30)}…` : selection;
      groups.push([
        { label: "copy", click: () => wc.copy() },
        ...(this.options.passageMenu?.(tab, selection) ?? []),
        { label: `search the web for “${short.replace(/\s+/g, " ")}”`, click: () => this.options.onSearch(selection, tab) },
      ]);
    }

    // nothing specific under the mouse: the page itself
    if (groups.length === 0) {
      const history = wc.navigationHistory;
      groups.push([
        { label: "back", enabled: history.canGoBack(), click: () => history.goBack() },
        { label: "forward", enabled: history.canGoForward(), click: () => history.goForward() },
        { label: "reload", click: () => wc.reload() },
      ]);
      if (!fjord) {
        groups.push([
          ...(isWebUrl(wc.getURL()) && !tab.private && !this.military ? [{ label: "save page offline", click: () => this.options.onSaveOffline(tab) }] : []),
          { label: "print…", click: () => wc.print() },
          { label: "copy page address", click: () => clipboard.writeText(wc.getURL()) },
        ]);
      }
    }

    const template = groups.flatMap((group, i) => (i === 0 ? group : [{ type: "separator" }, ...group]));
    Menu.buildFromTemplate(template).popup({ window: this.win, frame: params.frame ?? undefined });
  }

  // ---------- zoom, remembered per site and environment ----------

  zoomLevels() {
    return this.military ? {} : store.readData(this.dataKey, "zoom", {});
  }

  storedZoom(tab) {
    const host = hostOf(tab.url);
    if (!host) return 1;
    if (tab.private || this.military) return this.zoomMemory.get(`${tab.partition}|${host}`) ?? 1;
    const level = Number(this.zoomLevels()[host]);
    return ZOOM_STEPS.includes(level) ? level : 1;
  }

  applyZoom(tab) {
    if (!tab.view) return;
    tab.zoom = this.storedZoom(tab);
    tab.view.webContents.setZoomFactor(tab.zoom);
  }

  /** delta: +1 bigger, -1 smaller, 0 back to 100 % */
  zoomTab(tab, delta) {
    if (!tab?.view) return;
    const current = ZOOM_STEPS.reduce((best, z) => (Math.abs(z - tab.zoom) < Math.abs(best - tab.zoom) ? z : best), 1);
    const index = ZOOM_STEPS.indexOf(current);
    const next = delta === 0 ? 1 : ZOOM_STEPS[Math.min(Math.max(index + Math.sign(delta), 0), ZOOM_STEPS.length - 1)];
    const host = hostOf(tab.url);
    // every tab of the same site follows, like chrome
    for (const t of this.tabs) {
      if (t.partition !== tab.partition || (host ? hostOf(t.url) !== host : t !== tab)) continue;
      t.zoom = next;
      t.view?.webContents.setZoomFactor(next);
    }
    if (host) {
      if (tab.private || this.military) this.zoomMemory.set(`${tab.partition}|${host}`, next);
      else {
        const levels = this.zoomLevels();
        if (next === 1) delete levels[host];
        else levels[host] = next;
        try {
          store.writeData(this.dataKey, "zoom", levels);
        } catch {}
      }
    }
    this.push();
  }

  /** a private session ended: its zoom levels go too */
  forgetZoom(partition) {
    for (const key of [...this.zoomMemory.keys()]) if (key.startsWith(`${partition}|`)) this.zoomMemory.delete(key);
  }

  /** something on an https page was loaded without encryption */
  markMixed(webContentsId) {
    const tab = this.tabs.find((t) => t.view && !t.view.webContents.isDestroyed() && t.view.webContents.id === webContentsId);
    if (!tab || tab.mixed || !/^https:/i.test(tab.url)) return;
    tab.mixed = true;
    this.push();
  }

  zoomActive(delta) {
    this.zoomTab(this.active, delta);
  }

  // ---------- find on page ----------

  findInActive(text, { forward = true, next = false } = {}) {
    const tab = this.active;
    const query = String(text ?? "").slice(0, 500);
    if (!tab?.view) return;
    if (!query) {
      this.stopFind(true);
      this.options.onFound({ matches: 0, active: 0, final: true });
      return;
    }
    const again = next && this.finding?.id === tab.id && this.finding.text === query;
    this.finding = { id: tab.id, text: query };
    tab.view.webContents.findInPage(query, { forward, findNext: !again });
  }

  stopFind(keepOpen = false) {
    const tab = this.finding ? this.find(this.finding.id) : null;
    tab?.view?.webContents.stopFindInPage("keepSelection");
    if (!keepOpen) this.finding = null;
  }

  // ---------- memory: long-unused background tabs are put to sleep ----------

  discardInactive(now = Date.now(), afterMs = DISCARD_AFTER_MS) {
    let changed = false;
    for (const tab of this.tabs) {
      const wc = tab.view?.webContents;
      if (!wc || wc.isDestroyed() || tab.id === this.activeId) continue;
      // never: private tabs (nothing could bring them back), fjord pages, sound, loading,
      // typed input, running downloads, error screens
      if (tab.private || !isWebUrl(tab.url) || tab.error || tab.crashed) continue;
      if (tab.loading || tab.typed || tab.audible || wc.isCurrentlyAudible()) continue;
      if (this.options.hasDownloads?.(wc)) continue;
      if (now - (tab.lastActive || 0) < afterMs) continue;
      // keep the back/forward history (and scroll positions) for when the tab wakes up
      try {
        tab.history = { entries: wc.navigationHistory.getAllEntries(), index: wc.navigationHistory.getActiveIndex() };
      } catch {
        tab.history = null;
      }
      this.destroyView(tab);
      tab.discarded = true;
      tab.loading = false;
      changed = true;
    }
    if (changed) this.push();
    return changed;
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
          canGoBack: Boolean(history?.canGoBack() || t.backUrl),
          canGoForward: Boolean(history?.canGoForward()),
          private: t.private,
          error: t.error,
          crashed: t.crashed,
          offline: this.options.describeOffline(t.url),
          // the id of its saved copy, if the library has one (private tabs aren't compared)
          saved: t.private || this.military || !isWebUrl(t.url) ? null : this.options.savedCopy(t.url)?.id ?? null,
          security: securityOf(t.url, t.error, t.mixed),
          pinned: t.pinned,
          audible: t.audible,
          muted: t.muted,
          zoom: t.zoom,
          discarded: Boolean(t.discarded),
        };
      }),
    };
  }

  push() {
    if (!this.win.isDestroyed()) this.win.webContents.send("tabs:state", this.state());
  }

  // ---------- session restore (never military mode or private tabs) ----------

  scheduleSave() {
    if (!this.dataKey || this.military || this.frozen) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveNow(), SAVE_DELAY_MS);
  }

  saveNow() {
    clearTimeout(this.saveTimer);
    if (!this.dataKey || this.military || this.frozen) return;
    const kept = this.tabs.filter((t) => !t.private && t.url);
    const active = Math.max(0, kept.findIndex((t) => t.id === this.activeId));
    try {
      store.writeData(this.dataKey, "tabs", {
        tabs: kept.map((t) => ({ url: t.url, title: t.title, ...(t.pinned ? { pinned: true } : {}), ...(t.trip ? { trip: t.trip } : {}), ...historyToSave(t) })),
        active,
      });
    } catch (error) {
      // the next change saves again; a failed save never interrupts browsing
      console.error("fjord tabs:", error.message);
    }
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
