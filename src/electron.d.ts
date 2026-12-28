import type { Bookmark, CaptureJob, DownloadItem, LibraryItem, LocalSearchResponse, OpenTab, RouteData, Suggestion, TabState, TripPack } from "./browser/types.ts";
import type { EnvironmentId } from "./fjordranger/environments.ts";
import type { Mode } from "./fjordranger/modes.ts";

export type SearchEngine = "google" | "brave" | "duckduckgo" | "custom";
export type SearchScope = "auto" | "web" | "local";

export interface SearchSettings {
  engine: SearchEngine;
  customTemplate: string;
  engines: { id: Exclude<SearchEngine, "custom">; label: string }[];
}

/** app state kept by the main process (app.json); never contains the passcode hash */
export interface AppState {
  name: string | null;
  hasName: boolean;
  environment: EnvironmentId | null;
  mode: Mode;
  dark: boolean;
  hasPasscode: boolean;
  locked: boolean;
  importOffered?: boolean;
  /** null = the system's downloads folder */
  downloadFolder?: string | null;
  askDownload?: boolean;
  /** step of the reading view's text size */
  readingSize?: number;
}

export type AppPatch = Partial<Pick<AppState, "name" | "environment" | "mode" | "dark" | "importOffered" | "downloadFolder" | "askDownload" | "readingSize">>;

export interface ChromeProfile {
  id: string;
  name: string;
  browser: string;
  hasBookmarks: boolean;
  hasHistory: boolean;
}

export interface SiteInfo {
  origin: string | null;
  host: string;
  security: "secure" | "mixed" | "insecure" | "internal" | "file" | "error";
  privateSession: boolean;
  permissions: { name: "camera" | "microphone" | "location" | "notifications"; state: "allow" | "block" | "ask" }[];
}

export interface BackupSummary {
  bookmarks?: number;
  visits?: number;
  resources?: number;
  packs?: number;
}

/** an offline map region fjord ranger offers (maps/catalog.json), with what is true right now */
export interface MapRegion {
  id: string;
  name: string;
  source: "bundled" | "url";
  size: number;
  bounds: [number, number, number, number];
  minzoom: number;
  maxzoom: number;
  dataDate: string;
  attribution: string;
  license: string;
  itemId: string | null;
  status: "available" | "downloading" | "installing" | "failed" | "cancelled" | "installed";
  received: number;
  error: string;
}

/** how maps cover a route, from their real tiles; each map on its own (the view shows one at a time) */
export interface RouteCoverage {
  /** the map with the most of the route, or null if none has any */
  best: string | null;
  /** share of the route on the best map, 0..1 */
  covered: number;
  /** share of the route on any of the maps together (not shown as one map) */
  together: number;
  /** every map checked, most coverage first */
  maps: { mapId: string; covered: number; damaged: number; unsupported: number; empty: number }[];
  checked: number;
  /** stretches the best map doesn't have */
  gaps: [number, number][][];
  error?: boolean;
}

export interface Favorite {
  title: string;
  url: string;
}

export interface PackName {
  id: string;
  name: string;
  items: string[];
}

export type SaveResult = { ok: true; item?: LibraryItem; reused?: boolean; pack?: { id: string; name: string } } | { ok: false; error: string };

export interface TabsSnapshot {
  activeId: string | null;
  canReopen?: boolean;
  tabs: TabState[];
}

export interface OverlayMenuItem {
  label: string;
  /** small heading shown above this item */
  section?: string;
  checked?: boolean;
  disabled?: boolean;
}

export interface SuggestionOverlayData {
  /** "suggestions" (address bar) or "menu" (browser menu) */
  kind?: "suggestions" | "menu";
  menu?: OverlayMenuItem[];
  items: Suggestion[];
  highlighted: number;
  themeClass: string;
  dark: boolean;
}

type Unsubscribe = () => void;

/** what both preloads expose; each one only has the groups it needs ("window" vs "fjord" pages) */
export type AtlasGateReason = "page" | "private" | "mode" | "locked";
export type AtlasDetail = "standard" | "detailed";
export type AtlasBox = [number, number, number, number];

export interface AtlasRequest {
  bbox: AtlasBox;
  detail: AtlasDetail;
  sourceId: string;
  name?: string;
  packId?: string | null;
  estimate?: number | null;
}

export interface AtlasConnection {
  ok: boolean;
  state: "online" | "offline" | "unreachable" | "no-ranges" | "provider" | "refused" | "none";
  error?: string;
  /** the date of the map data in the source right now, read from the source itself */
  dataDate?: string;
}

/** a map of exactly the chosen area and detail that's already in the library */
export interface AtlasExisting {
  id: string;
  title: string;
  size: number;
  dataDate: string;
}

export interface AtlasStatus {
  extractor: boolean;
  /** why no maps can be made here (missing, damaged, blocked by the system), or "" */
  extractorProblem: string;
  overview: boolean;
  overviewInfo: { maxzoom: number; dataDate: string; attribution: string };
  online: boolean;
  sources: { id: string; name: string; provider: string; dataDate: string; attribution: string; license: string; maxzoom: number }[];
  local: { id: string; itemId: string; title: string; bounds: AtlasBox; maxzoom: number; dataDate: string }[];
  defaultSource: string | null;
  details: Record<AtlasDetail, { maxzoom: number; maxAreaKm2: number }>;
  maxBytes: number;
  job: AtlasJob | null;
}

export type AtlasEstimate =
  | {
      ok: true;
      bytes: number;
      download: number;
      tiles: number;
      maxzoom: number;
      bbox: AtlasBox;
      km: { width: number; height: number };
      local: boolean;
      tooLarge: boolean;
      limit: number;
      error?: string;
    }
  | { ok: false; error?: string; existing?: AtlasExisting; tooLarge?: boolean; busy?: boolean; superseded?: boolean; connection?: AtlasConnection["state"] };

export interface AtlasJob {
  id: string;
  state: "preparing" | "downloading" | "verifying" | "saving" | "saved" | "failed" | "cancelled";
  percent: number | null;
  name: string;
  bbox: AtlasBox;
  detail: AtlasDetail;
  sourceId: string;
  packId: string | null;
  estimate: number | null;
  error: string;
  tooLarge: boolean;
  result: {
    itemId: string;
    title: string;
    size: number;
    dataDate: string;
    bbox: AtlasBox;
    minzoom: number;
    maxzoom: number;
    attribution: string;
    sourceName: string;
    packAdded: { id: string; name: string } | null;
    packError: string;
  } | null;
}

export interface ElectronBridge {
  isElectron: true;
  context: "window" | "fjord";
  app: {
    get: () => Promise<AppState>;
    set: (patch: AppPatch) => Promise<AppState>;
    lock: () => Promise<boolean>;
    unlock?: (pin: string) => Promise<boolean>;
    setPasscode: (pin: string) => Promise<boolean>;
    removePasscode: () => Promise<boolean>;
    clearAll: () => Promise<boolean>;
    migrate?: (data: Record<string, string>) => Promise<boolean>;
    onChanged: (callback: (state: AppState) => void) => Unsubscribe;
  };
  /** window only */
  ui?: {
    setScreen: (screen: "browser" | "fullscreen") => void;
    onFocusAddress: (callback: () => void) => Unsubscribe;
    onFind?: (callback: (command: { open?: boolean; step?: number }) => void) => Unsubscribe;
    onSaving?: (callback: (info: { id: string }) => void) => Unsubscribe;
    onSaved?: (callback: (info: { id: string; ok: boolean; error: string }) => void) => Unsubscribe;
    /** something was kept from this tab; url is the fjord page that shows it */
    onNotice?: (callback: (info: { id: string; text: string; label: string; url: string }) => void) => Unsubscribe;
    onSaveMenu?: (callback: () => void) => Unsubscribe;
  };
  /** settings page: local backup and restore */
  backup?: {
    create: () => Promise<{ ok: true; size: number; summary: BackupSummary } | { ok: false; error: string } | null>;
    choose: () => Promise<
      { ok: true; token: string; file: string; createdAt: string; summary: BackupSummary } | { ok: false; error: string } | null
    >;
    restore: (token: string) => Promise<{ ok: true; safety: string } | { ok: false; error: string }>;
  };
  /** fjord pages: offline map regions and the map view's bounded read bridge */
  maps?: {
    regions: () => Promise<MapRegion[]>;
    install: (regionId: string) => Promise<{ ok: true; item: LibraryItem } | { ok: false; error: string }>;
    cancel: (regionId: string) => void;
    dismiss: (regionId: string) => void;
    read: (itemId: string, offset: number, length: number) => Promise<Uint8Array>;
    coverage: (routeId: string, mapIds: string[]) => Promise<RouteCoverage | null>;
    onChanged: (callback: (regions: MapRegion[]) => void) => Unsubscribe;
  };
  /** fjord://atlas only (offroad mode, normal tabs): making offline maps of an area */
  atlas?: {
    gate: () => Promise<{ reason: AtlasGateReason | null }>;
    enterOffroad: () => Promise<boolean>;
    openNormal: () => Promise<boolean>;
    status: () => Promise<AtlasStatus>;
    connection: () => Promise<AtlasConnection>;
    overview: (offset: number, length: number) => Promise<Uint8Array>;
    /** answered from this computer: needs no connection and no map maker */
    existing: (request: Pick<AtlasRequest, "bbox" | "detail" | "packId">) => Promise<AtlasExisting | null>;
    estimate: (request: AtlasRequest) => Promise<AtlasEstimate>;
    start: (request: AtlasRequest) => Promise<{ ok: true; id: string } | { ok: false; error: string; tooLarge?: boolean; existing?: AtlasExisting }>;
    cancel: () => Promise<boolean>;
    dismiss: () => Promise<void>;
    onChanged: (callback: (job: AtlasJob | null) => void) => Unsubscribe;
  };
  /** fjord pages: favorites on the home page, per environment */
  favorites?: {
    get: () => Promise<Favorite[]>;
    set: (list: Favorite[]) => Promise<Favorite[]>;
  };
  /** window only: find on page */
  find?: {
    query: (text: string, options?: { forward?: boolean; next?: boolean }) => void;
    stop: () => void;
    onResult: (callback: (result: { matches: number; active: number; final: boolean }) => void) => Unsubscribe;
  };
  /** window only */
  tabs?: {
    get: () => Promise<TabsSnapshot>;
    create: (options?: { private?: boolean }) => void;
    close: (id: string) => void;
    activate: (id: string) => void;
    navigate: (url: string) => void;
    back: () => void;
    forward: () => void;
    reload: () => void;
    stop: () => void;
    setBounds: (rect: { x: number; y: number; width: number; height: number }) => void;
    /** target: a trip pack's id, "new" for a new one, nothing for the library only */
    saveOffline: (target?: string | null) => Promise<SaveResult>;
    /** one of fjord ranger's own pages, in the tab that already shows it or in a new one */
    showPage: (url: string) => void;
    reopen: () => void;
    move?: (id: string, index: number) => void;
    pin?: (id: string, pinned: boolean) => void;
    duplicate?: (id: string) => void;
    mute?: (id: string, muted: boolean) => void;
    menu?: (id: string) => void;
    zoom?: (delta: number) => void;
    onState: (callback: (snapshot: TabsSnapshot) => void) => Unsubscribe;
  };
  /** window: show/hide + events; overlay page: data, pick, hover, size */
  suggestionsOverlay?: {
    show?: (data: SuggestionOverlayData, rect: { x: number; y: number; width: number }) => void;
    hide?: () => void;
    onPicked?: (callback: (index: number) => void) => Unsubscribe;
    onHovered?: (callback: (index: number) => void) => Unsubscribe;
    onDismiss?: (callback: () => void) => Unsubscribe;
    onData?: (callback: (data: SuggestionOverlayData) => void) => Unsubscribe;
    ready?: () => void;
    pick?: (index: number) => void;
    hover?: (index: number) => void;
    size?: (height: number) => void;
  };
  /** window only: the active tab's site */
  site?: {
    info: () => Promise<SiteInfo | null>;
    setPermission: (name: string, state: "allow" | "block" | "ask") => Promise<boolean>;
  };
  /** read-only import from google chrome: bookmarks and history only */
  chrome?: {
    profiles: () => Promise<ChromeProfile[]>;
    importData: (options: { profile: string; environment: "blue-waters" | "white-highlands"; bookmarks: boolean; history: boolean }) => Promise<
      { ok: true; bookmarks: number | null; history: number | null; historyLimit?: number; errors: string[] } | { ok: false; error: string }
    >;
  };
  /** clear the current environment's history, cookies and site data, or site permissions */
  clearData?: (what: { history?: boolean; siteData?: boolean; permissions?: boolean }) => Promise<boolean>;
  /** fjord pages only */
  page?: {
    info: () => Promise<{ private: boolean; military: boolean; mode: Mode; online: boolean; version?: string }>;
    navigate: (url: string) => Promise<boolean>;
  };
  /** every search box: a website, a web search (provider page) or a search on this device */
  searchDispatch: (text: string, scope?: SearchScope) => Promise<{ url: string; kind: "page" | "visit" | "web" | "local"; query?: string } | null>;
  /** instant suggestions from this computer only (history, bookmarks, tabs, saved resources) */
  suggest: (query: string) => Promise<Suggestion[]>;
  openSuggestion: (item: Suggestion) => Promise<boolean>;
  /** fjord pages only: search the local index */
  localSearch?: (query: string) => Promise<LocalSearchResponse>;
  /** fjord pages only */
  searchSettings?: {
    get: () => Promise<SearchSettings>;
    set: (patch: { engine?: SearchEngine; customTemplate?: string }) => Promise<{ ok: true; settings: SearchSettings } | { ok: false; error: string }>;
  };
  /** fjord pages only: the offline library */
  library?: {
    list: () => Promise<LibraryItem[]>;
    get: (id: string) => Promise<LibraryItem | null>;
    open: (id: string) => Promise<boolean>;
    update: (id: string, patch: { title?: string; tags?: string[]; body?: string }) => Promise<LibraryItem | null>;
    remove: (id: string) => Promise<boolean>;
    createNote: (note: { title: string; body: string }) => Promise<LibraryItem>;
    importFiles: () => Promise<{ added: LibraryItem[]; failed: { file: string; error: string }[] }>;
    route: (id: string) => Promise<RouteData | null>;
    search: (query: string) => Promise<{ itemId: string; snippet: string }[]>;
    refresh: (id: string) => Promise<{ ok: true; item: LibraryItem } | { ok: false; error: string }>;
    /** the html inside a saved page (only ever read, never shown as it is), or null */
    article: (id: string) => Promise<{ item: LibraryItem; html: string } | null>;
    articleImage: (id: string, address: string) => Promise<{ type: string; bytes: Uint8Array } | null>;
    /** keeps a passage as a note with its source */
    highlight: (id: string, quote: string) => Promise<LibraryItem | null>;
    onChanged: (callback: (change: { kind: string }) => void) => Unsubscribe;
  };
  history: {
    get: () => Promise<string[]>;
    add: (query: string) => Promise<string[]>;
    clear?: () => Promise<string[]>;
    visits?: () => Promise<{ url: string; title: string; time: number }[]>;
    removeVisit?: (url: string) => Promise<boolean>;
    onChanged: (callback: (change: { kind: string }) => void) => Unsubscribe;
  };
  bookmarks?: {
    get: () => Promise<Bookmark[]>;
    toggle: (bookmark: Bookmark) => Promise<Bookmark[]>;
    update?: (url: string, patch: { title?: string; folder?: string }) => Promise<Bookmark[]>;
    importFile?: () => Promise<{ added: number; error?: string } | null>;
    exportFile?: () => Promise<boolean>;
    onChanged: (callback: (change: { kind: string }) => void) => Unsubscribe;
  };
  /** fjord pages, not in private tabs: saving open tabs into a trip pack */
  capture?: {
    tabs: () => Promise<{ private: boolean; tabs: OpenTab[] }>;
    status: () => Promise<CaptureJob | null>;
    start: (packId: string, tabIds: string[]) => Promise<{ ok: true; id: string } | { ok: false; error: string }>;
    retry: () => Promise<boolean>;
    cancel: () => Promise<boolean>;
    dismiss: () => Promise<void>;
    onChanged: (callback: (job: CaptureJob | null) => void) => Unsubscribe;
  };
  /** trip packs (the window only gets their names, for the save menu) */
  packs?: {
    names?: () => Promise<PackName[]>;
    list?: () => Promise<TripPack[]>;
    get?: (id: string) => Promise<TripPack | null>;
    create?: (info: { name?: string }) => Promise<TripPack>;
    update?: (id: string, patch: { name?: string; notes?: string; cover?: string | null }) => Promise<TripPack | null>;
    duplicate?: (id: string) => Promise<TripPack | null>;
    remove?: (id: string) => Promise<boolean>;
    addItems?: (id: string, itemIds: string[]) => Promise<TripPack | null>;
    removeItem?: (id: string, itemId: string) => Promise<TripPack | null>;
    setChecklist?: (id: string, checklist: { id?: string; text: string; done: boolean }[]) => Promise<TripPack | null>;
    addFiles?: (id: string) => Promise<{ added: LibraryItem[]; failed: { file: string; error: string }[] } | null>;
    exportFile?: (id: string) => Promise<{ ok: true; size: number; resources: number } | { ok: false; error: string } | null>;
    importFile?: () => Promise<{ ok: true; pack: TripPack; skipped: number } | { ok: false; error: string } | null>;
    createSample?: () => Promise<TripPack | null>;
    removeSample?: (id: string) => Promise<boolean>;
    dropMissing?: (id: string) => Promise<TripPack | null>;
    openTrip?: (id: string) => Promise<{ opened: number; already: number; left: number; unusable: number; online: boolean } | null>;
    onChanged: (callback: (change: { kind: string }) => void) => Unsubscribe;
  };
  downloads?: {
    get: () => Promise<DownloadItem[]>;
    cancel: (id: string) => void;
    pause?: (id: string) => void;
    resume?: (id: string) => void;
    retry?: (id: string) => void;
    folder?: () => Promise<string>;
    chooseFolder?: () => Promise<string | null>;
    open: (id: string) => void;
    show: (id: string) => void;
    clear?: () => void;
    onChanged: (callback: (list: DownloadItem[]) => void) => Unsubscribe;
  };
}

declare global {
  interface Window {
    electron?: ElectronBridge;
  }
}
