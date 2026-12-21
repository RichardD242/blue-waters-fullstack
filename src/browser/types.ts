export interface SearchResult {
  title: string;
  url: string;
  description: string;
}

export type Bookmark = SearchResult;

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
}

/** what the results page works with */
export interface SearchState {
  id: string;
  query: string;
  results: SearchResult[] | null;
  elapsedMs: number;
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
