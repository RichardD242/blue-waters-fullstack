import type { OfflinePage } from "./browser/types.ts";


declare global {
  interface Window {
    electron?: {
      isElectron: true;
      /** web search results, always resolves; "blocked" means DuckDuckGo asked for a bot check */
      search: (
        query: string,
        options?: { cache?: boolean },
      ) => Promise<{
        status: "ok" | "blocked" | "error";
        results: { title: string; url: string; description: string }[];
        cached?: boolean;
      }>;
      /** live search suggestions, always resolves (empty array on any error) */
      suggest: (query: string) => Promise<string[]>;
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
