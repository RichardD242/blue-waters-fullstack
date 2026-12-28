export interface SearchResult {
  title: string;
  url: string;
  description: string;
}

export interface Bookmark {
  title: string;
  url: string;
  description: string;
  folder?: string;
  addedAt?: number;
}

/** a tab as the main process reports it (tabs:state) */
export interface TabState {
  id: string;
  url: string;
  title: string;
  favicon: string | null;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  private: boolean;
  /** the page couldn't load (the window shows an error screen) */
  error?: { code: number; description: string; url: string } | null;
  crashed?: boolean;
  /** what the site information button shows */
  security?: "secure" | "mixed" | "insecure" | "internal" | "file" | "error";
  pinned?: boolean;
  /** playing sound right now */
  audible?: boolean;
  muted?: boolean;
  /** page zoom, 1 = 100 % */
  zoom?: number;
  /** put to sleep to save memory: it reloads when shown */
  discarded?: boolean;
  /** the id of this address's saved copy, if there is one */
  saved?: string | null;
  /** the tab shows a saved offline copy */
  offline?: { id: string; title: string; sourceUrl: string; savedAt: string; kind: string } | null;
}

/** an address bar / search box suggestion (built by the main process from local data) */
export interface Suggestion {
  type: "visit" | "search" | "device" | "tab" | "bookmark" | "history" | "page" | "saved";
  label: string;
  value: string;
  detail?: string;
  tabId?: string;
}

/** one result of a search on this device (fjord://search) */
export interface LocalResult {
  id: string;
  type: "page" | "pdf" | "document" | "note" | "route" | "map" | "image" | "history" | "visit" | "bookmark" | "pack";
  title: string;
  url: string;
  /** text around the match; \u0002 … \u0003 mark the matching words */
  snippet: string;
  itemId?: string;
  packId?: string;
  query?: string;
  savedAt?: number;
  size?: number;
  /** true = really on this computer and usable offline */
  available: boolean;
}

export interface LocalSearchResponse {
  results: LocalResult[];
  elapsedMs: number;
  online: boolean;
}

export type LibraryKind = "page" | "pdf" | "document" | "note" | "route" | "map" | "image";

/** something saved in the offline library */
export interface LibraryItem {
  id: string;
  kind: LibraryKind;
  fileType: string;
  title: string;
  sourceUrl: string;
  size: number;
  savedAt: string;
  updatedAt?: string;
  tags: string[];
  body?: string;
  meta?: Record<string, unknown>;
  available: boolean;
  fileUrl: string | null;
}

export interface RouteData {
  name: string;
  description: string;
  waypoints: string[];
  points: number;
  km: number;
  /** metres climbed, null when the file has no elevations */
  ascent?: number | null;
  segments?: number;
  bounds: [number, number, number, number] | null;
  line: [number, number][];
  /** each track segment on its own ([lat, lon]) */
  parts?: [number, number][][];
}

/** one line of the look over a pack before leaving */
export interface ReviewRow {
  itemId: string | null;
  title: string;
  kind: LibraryKind | null;
  /** attention: not usable offline yet. hint: works, but worth a look */
  state: "ok" | "checking" | "attention" | "hint";
  text: string;
  fix:
    | { type: "refresh" | "atlas" | "add-files" | "open" | "drop-missing" }
    | { type: "add-item"; itemId: string; label: string }
    | { type: "add-region"; regionId: string; label: string }
    | null;
}

export interface TripPack {
  id: string;
  name: string;
  cover: string | null;
  notes: string;
  checklist: { id: string; text: string; done: boolean }[];
  items: string[];
  sample: boolean;
  createdAt: string;
  updatedAt: string;
  resources: LibraryItem[];
  size: number;
  /** based on the files really on this computer and on maps that cover the routes */
  readiness: "empty" | "ready" | "partial" | "checking";
  available: number;
  total: number;
  /** listed in the pack, but the file isn't on this computer */
  missing?: number;
  /** each route: does an offline map in this pack really cover it (from its tiles)? */
  routes?: {
    id: string;
    title: string;
    state: "ready" | "partial" | "route-only" | "map-needed" | "invalid" | "checking";
    /** share on the best single map */
    covered: number;
    /** share on all the pack's maps together */
    together?: number;
    /** the best map */
    mapId?: string | null;
    /** maps with any of the route */
    mapIds: string[];
    damaged?: boolean;
    unsupported?: boolean;
    regionId?: string;
    regionName?: string;
    reason?: string;
  }[];
  /** why the pack isn't ready, in plain words */
  issues?: string[];
  /** everything in the pack as it really is on this computer, what needs attention first */
  review?: ReviewRow[];
}

/** an open website that can be saved into a trip pack */
export interface OpenTab {
  id: string;
  url: string;
  title: string;
  /** already in the offline library: used as it is */
  saved: { id: string; savedAt: string } | null;
  problem: string;
}

/** several open tabs being saved into a trip pack, one after the other */
export interface CaptureJob {
  id: string;
  packId: string;
  packName: string;
  state: "saving" | "done" | "cancelled";
  pages: { url: string; title: string; state: "waiting" | "saving" | "saved" | "reused" | "failed" | "cancelled"; error: string; itemId: string | null }[];
}

export interface DownloadItem {
  id: string;
  filename: string;
  url: string;
  state: "progressing" | "completed" | "cancelled" | "interrupted";
  paused?: boolean;
  /** from a private session */
  private?: boolean;
  canResume?: boolean;
  received: number;
  total: number;
  savePath: string;
  startedAt: number;
}

