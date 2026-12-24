import type { ReactNode } from "react";
import HomePage from "./HomePage.tsx";
import SearchPage from "./SearchPage.tsx";
import HistoryPage from "./HistoryPage.tsx";
import OfflinePage from "./OfflinePage.tsx";
import SuggestionsPage from "./SuggestionsPage.tsx";
import BookmarksPage from "./BookmarksPage.tsx";
import DownloadsPage from "./DownloadsPage.tsx";
import { usePageTheme } from "./usePage.ts";

// fjord://<page>: the same components as before, now as real pages in a tab
export default function FjordPage({ page }: { page: string }) {
  if (page === "suggestions") return <SuggestionsPage />;
  return <Shell>{pageFor(page)}</Shell>;
}

function pageFor(page: string) {
  switch (page) {
    case "search":
      return <SearchPage />;
    case "history":
      return <HistoryPage />;
    case "offline":
      return <OfflinePage />;
    case "settings":
      return <HomePage settings />;
    case "bookmarks":
      return <BookmarksPage />;
    case "downloads":
      return <DownloadsPage />;
    default:
      return <HomePage />;
  }
}

function Shell({ children }: { children: ReactNode }) {
  const theme = usePageTheme();
  return (
    <div className={`${theme.className} ${theme.forceDark ? "dark" : ""} flex min-h-screen flex-col bg-white dark:bg-slate-900`}>
      {children}
    </div>
  );
}
