export interface SearchResult {
  title: string;
  url: string;
  description: string;
}

export type Bookmark = SearchResult;

export type TabMode = "home" | "search" | "history" | "site";

export interface Tab {
  id: string;
  mode: TabMode;
  title: string;
  query: string;
  url: string;
  results: SearchResult[] | null;
  elapsedMs: number;
  private: boolean;
}
