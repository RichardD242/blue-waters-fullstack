import type { Bookmark, OfflinePage, TabState } from "./browser/types.ts";
import type { EnvironmentId } from "./fjordranger/environments.ts";
import type { Mode } from "./fjordranger/modes.ts";

export type SearchStatus = "ok" | "error" | "offline" | "not-configured" | "rate-limited";
export type SearchProvider = "searxng" | "brave" | "none";

export interface SearchSettings {
  provider: SearchProvider;
  searxngUrl: string;
  language: string;
  hasBraveKey: boolean;
  /** "encrypted" = saved with the OS keychain, "session" = kept in memory until the app closes */
  keyStorage: "encrypted" | "session";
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
}

export type AppPatch = Partial<Pick<AppState, "name" | "environment" | "mode" | "dark">>;

export interface TabsSnapshot {
  activeId: string | null;
  tabs: TabState[];
}

export interface SuggestionOverlayData {
  items: { type: "visit" | "search" | "history" | "online"; label: string; value: string }[];
  highlighted: number;
  themeClass: string;
  dark: boolean;
}

type Unsubscribe = () => void;

/** what both preloads expose; each one only has the groups it needs ("window" vs "fjord" pages) */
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
    saveOffline: () => Promise<{ ok: true; entry: OfflinePage } | { ok: false; error: string }>;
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
  /** fjord pages only */
  page?: {
    info: () => Promise<{ private: boolean; military: boolean }>;
    navigate: (url: string) => Promise<boolean>;
  };
  /** fjord pages only: web search results (SearXNG or Brave), always resolves */
  search?: (
    query: string,
    options?: { cache?: boolean },
  ) => Promise<{
    status: SearchStatus;
    results: { title: string; url: string; description: string }[];
    cached?: boolean;
    /** extra hint for "error" / "not-configured" */
    message?: string;
    /** first run, search server never worked yet: show the "set up search" hint */
    setupHint?: boolean;
  }>;
  /** live search suggestions, always resolves (empty array on any error) */
  suggest: (query: string) => Promise<string[]>;
  /** fjord pages only */
  searchSettings?: {
    get: () => Promise<SearchSettings>;
    set: (patch: {
      provider?: SearchProvider;
      searxngUrl?: string;
      language?: string;
      braveKey?: string;
      removeBraveKey?: boolean;
    }) => Promise<{ ok: true; settings: SearchSettings } | { ok: false; error: string }>;
    test: (provider?: SearchProvider) => Promise<{ ok: boolean; message: string }>;
  };
  /** fjord pages only */
  offline?: {
    list: () => Promise<OfflinePage[]>;
    remove: (id: string) => Promise<boolean>;
  };
  history: {
    get: () => Promise<string[]>;
    add: (query: string) => Promise<string[]>;
    clear: () => Promise<string[]>;
    onChanged: (callback: (change: { kind: string }) => void) => Unsubscribe;
  };
  /** fjord pages only */
  bookmarks?: {
    get: () => Promise<Bookmark[]>;
    toggle: (bookmark: Bookmark) => Promise<Bookmark[]>;
    onChanged: (callback: (change: { kind: string }) => void) => Unsubscribe;
  };
}

declare global {
  interface Window {
    electron?: ElectronBridge;
  }
}
