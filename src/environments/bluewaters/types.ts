export type TabMode = "home" | "history" | "saved" | "site";

export interface Tab {
  id: string;
  mode: TabMode;
  title: string;
  /** the search text when the tab shows a search engine results page, otherwise "" */
  query: string;
  url: string;
  private: boolean;
}

export interface Bookmark {
  title: string;
  url: string;
}
