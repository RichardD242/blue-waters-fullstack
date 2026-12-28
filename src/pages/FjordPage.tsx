import { useEffect } from "react";
import type { ReactNode } from "react";
import HomePage from "./HomePage.tsx";
import SearchPage from "./SearchPage.tsx";
import HistoryPage from "./HistoryPage.tsx";
import OfflinePage from "./OfflinePage.tsx";
import SuggestionsPage from "./SuggestionsPage.tsx";
import BookmarksPage from "./BookmarksPage.tsx";
import DownloadsPage from "./DownloadsPage.tsx";
import OfflineItemPage from "./OfflineItemPage.tsx";
import PacksPage from "./PacksPage.tsx";
import PackPage from "./PackPage.tsx";
import SaveTabsPage from "./SaveTabsPage.tsx";
import AboutPage from "./AboutPage.tsx";
import MapsPage from "./MapsPage.tsx";
import AtlasPage from "./AtlasPage.tsx";
import { usePageTheme } from "./usePage.ts";

// fjord://<page>: the same components as before, now as real pages in a tab
export default function FjordPage({ page }: { page: string }) {
  if (page === "suggestions") return <SuggestionsPage />;
  return <Shell>{pageFor(page)}</Shell>;
}

function pageFor(page: string) {
  // fjord://offline/<id> and fjord://packs/<id>
  const sub = decodeURIComponent(window.location.pathname.replace(/^\/+|\/+$/g, ""));
  if (page === "offline" && sub) return <OfflineItemPage id={sub} />;
  if (page === "packs") {
    const params = new URLSearchParams(window.location.search);
    if (!sub && params.get("save") === "tabs") return <SaveTabsPage packId={params.get("pack")} />;
    return sub ? <PackPage id={sub} /> : <PacksPage />;
  }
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
    case "about":
      return <AboutPage />;
    case "maps":
      return <MapsPage />;
    case "atlas":
      return <AtlasPage />;
    default:
      return <HomePage />;
  }
}

function Shell({ children }: { children: ReactNode }) {
  const theme = usePageTheme();
  // scrollbars and form controls belong to the whole page: dark modes tell the browser too
  useEffect(() => {
    document.documentElement.style.colorScheme = theme.forceDark ? "dark" : "";
    document.documentElement.style.scrollbarColor = theme.forceDark ? "#7d8a91 transparent" : "";
  }, [theme.forceDark]);
  return (
    <div className={`${theme.className} ${theme.forceDark ? "dark" : ""} flex min-h-screen flex-col bg-white dark:bg-slate-900`}>
      {children}
    </div>
  );
}
