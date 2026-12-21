import type { OfflinePage } from "./browser/types.ts";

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

declare global {
  interface Window {
    electron?: {
      isElectron: true;
      /** web search results (SearXNG or Brave), always resolves */
      search: (
        query: string,
        options?: { cache?: boolean },
      ) => Promise<{
        status: SearchStatus;
        results: { title: string; url: string; description: string }[];
        cached?: boolean;
        /** extra hint for "error" / "not-configured" */
        message?: string;
      }>;
      /** live search suggestions, always resolves (empty array on any error) */
      suggest: (query: string) => Promise<string[]>;
      /** search settings, kept by the main process (the brave key never reaches the page) */
      searchSettings: {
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
      /** wipe an in-memory website session ("military" | "private") */
      clearSession: (name: string) => Promise<boolean>;
      offline: {
        list: () => Promise<OfflinePage[]>;
        save: (webContentsId: number) => Promise<{ ok: true; entry: OfflinePage } | { ok: false; error: string }>;
        remove: (id: string) => Promise<boolean>;
      };
    };
  }
}
