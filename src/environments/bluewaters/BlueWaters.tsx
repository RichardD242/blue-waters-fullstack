import { useEffect } from "react";
import { History, EyeOff } from "lucide-react";
import TabBar from "./components/TabBar.tsx";
import AddressBar from "./components/AddressBar.tsx";
import SiteFrame from "./components/SiteFrame.tsx";
import HomeView from "./views/HomeView.tsx";
import SearchView from "./views/SearchView.tsx";
import HistoryView from "./views/HistoryView.tsx";
import { useTabs } from "./hooks/useTabs.ts";
import { useSearchHistory } from "./hooks/useSearchHistory.ts";
import { useBookmarks } from "./hooks/useBookmarks.ts";
import { useSearchEngine } from "./hooks/useSearchEngine.ts";
import { hostnameOf } from "./utils/url.ts";
import type { SearchResult, Tab } from "./types.ts";
import type { DarkModeControls } from "../../fjordranger/hooks/useDarkMode.ts";
import type { LockControls } from "../../fjordranger/hooks/useLock.ts";

interface BlueWatersProps {
  lock: LockControls;
  name: string;
  dark: DarkModeControls;
  onChangeEnvironment: () => void;
  onClearName: () => void;
}

// coastal environment: search engine + browser
export default function BlueWaters({ lock, name, dark: darkMode, onChangeEnvironment, onClearName }: BlueWatersProps) {
  const { tabs, activeTab, openTab, closeTab, setActiveId, updateTab } = useTabs();
  const { dark, toggle } = darkMode;
  const { history, addEntry, clearHistory } = useSearchHistory();
  const { bookmarks, isBookmarked, toggleBookmark } = useBookmarks();
  const { engine, setEngine } = useSearchEngine();

  useEffect(() => {
    document.title = activeTab.title !== "new tab" ? `${activeTab.title} — blue waters` : "blue waters";
  }, [activeTab.title]);

  function runSearch(query: string) {
    const trimmed = query.trim();
    if (!trimmed) return;
    if (!activeTab.private) {
      addEntry(trimmed);
    }
    if (activeTab.mode === "search" && activeTab.query === trimmed) {
      return;
    }
    updateTab(activeTab.id, { mode: "search", query: trimmed, url: "", title: trimmed, results: null, elapsedMs: 0 });
  }

  function saveResults(tab: Tab, results: SearchResult[], elapsedMs: number) {
    updateTab(tab.id, { results, elapsedMs });
  }

  function runVisit(url: string) {
    updateTab(activeTab.id, { mode: "site", query: "", url, title: hostnameOf(url) });
  }

  // the page moved by itself (clicked a link)
  function handleNavigate(tabId: string, url: string) {
    updateTab(tabId, { url, title: hostnameOf(url) });
  }

  function goHome() {
    updateTab(activeTab.id, { mode: "home", query: "", url: "", title: "new tab" });
  }

  function goHistory() {
    updateTab(activeTab.id, { mode: "history", query: "", url: "", title: "history" });
  }

  function openPrivateTab() {
    openTab("home", true);
  }

  return (
    <div className="flex min-h-screen flex-col bg-white dark:bg-slate-900">
      <TabBar tabs={tabs} activeId={activeTab.id} onSelect={setActiveId} onClose={closeTab} onNew={() => openTab("home")} />
      <div className="flex items-center justify-center border-b border-slate-100 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex w-full max-w-2xl items-center gap-3">
          <button type="button" onClick={goHome} className="shrink-0">
            <img src="./bluewaters/logo.png" alt="home" className="h-6 w-6" />
          </button>
          <AddressBar
            value={activeTab.mode === "site" ? activeTab.url : activeTab.query}
            history={history}
            isPrivate={activeTab.private}
            onSearch={runSearch}
            onVisit={runVisit}
          />
          <button
            type="button"
            onClick={openPrivateTab}
            aria-label="private mode"
            title="private mode"
            className="shrink-0 rounded-full border border-slate-200 p-2 text-slate-500 transition-colors duration-150 hover:border-[#2a3ce4] hover:text-[#2a3ce4] dark:border-slate-700 dark:text-slate-400"
          >
            <EyeOff size={16} />
          </button>
          <button
            type="button"
            onClick={goHistory}
            aria-label="history"
            className="shrink-0 rounded-full border border-slate-200 p-2 text-slate-500 transition-colors duration-150 hover:border-[#2a3ce4] hover:text-[#2a3ce4] dark:border-slate-700 dark:text-slate-400"
          >
            <History size={16} />
          </button>
        </div>
      </div>
      {activeTab.mode === "home" && (
        <HomeView
          dark={dark}
          onToggleDark={toggle}
          history={history}
          onSearch={runSearch}
          onVisit={runVisit}
          engine={engine}
          onChangeEngine={setEngine}
          lock={lock}
          isPrivate={activeTab.private}
          name={name}
          onChangeEnvironment={onChangeEnvironment}
          onClearName={onClearName}
        />
      )}
      {activeTab.mode === "search" && (
        <SearchView
          tab={activeTab}
          engine={engine}
          bookmarks={bookmarks}
          isBookmarked={isBookmarked}
          onToggleBookmark={toggleBookmark}
          onResults={saveResults}
          onOpen={runVisit}
        />
      )}
      {activeTab.mode === "history" && <HistoryView history={history} clearHistory={clearHistory} onSearch={runSearch} />}
      {activeTab.mode === "site" && (
        <SiteFrame key={activeTab.id} url={activeTab.url} onNavigate={(url) => handleNavigate(activeTab.id, url)} />
      )}
    </div>
  );
}
