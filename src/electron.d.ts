export {};

declare global {
  interface Window {
    electron?: {
      isElectron: true;
      /** web search results, always resolves; "blocked" means DuckDuckGo asked for a bot check */
      search: (query: string) => Promise<{
        status: "ok" | "blocked" | "error";
        results: { title: string; url: string; description: string }[];
        cached?: boolean;
      }>;
      /** live search suggestions, always resolves (empty array on any error) */
      suggest: (query: string) => Promise<string[]>;
    };
  }
}
