export interface SearchResult {
  title: string;
  url: string;
  description: string;
}

export type Bookmark = SearchResult;

export type TabMode = "home" | "search" | "history" | "site" | "offline";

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

/** a page saved for offline reading (offroad mode) */
export interface OfflinePage {
  id: string;
  title: string;
  url: string;
  file: string;
  fileUrl: string;
  size: number;
  savedAt: string;
}
