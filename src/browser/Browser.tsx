import { useEffect, useMemo, useRef, useState } from "react";
import { History, EyeOff, Download, Check, WifiOff, Loader2 } from "lucide-react";
import TabBar from "./components/TabBar.tsx";
import AddressBar from "./components/AddressBar.tsx";
import SiteFrame from "./components/SiteFrame.tsx";
import HomeView from "./views/HomeView.tsx";
import SearchView from "./views/SearchView.tsx";
import HistoryView from "./views/HistoryView.tsx";
import OfflineView from "./views/OfflineView.tsx";
import { useTabs } from "./hooks/useTabs.ts";
import { useSearchHistory } from "./hooks/useSearchHistory.ts";
import { useBookmarks } from "./hooks/useBookmarks.ts";
import { useSearchEngine } from "./hooks/useSearchEngine.ts";
import { createStore } from "./storage.ts";
import { hostnameOf } from "./utils/url.ts";
import type { BrowserTheme } from "./theme.ts";
import type { OfflinePage, SearchResult, Tab } from "./types.ts";
import type { DarkModeControls } from "../fjordranger/hooks/useDarkMode.ts";
import type { LockControls } from "../fjordranger/hooks/useLock.ts";
import { MODES } from "../fjordranger/modes.ts";
import type { Mode } from "../fjordranger/modes.ts";

interface BrowserProps {
  theme: BrowserTheme;
  mode: Mode;
  onChangeMode: (mode: Mode) => void;
  lock: LockControls;
  name: string;
  dark: DarkModeControls;
  onChangeEnvironment: () => void;
  onClearName: () => void;
}

const toolbarButton =
  "shrink-0 rounded-full border border-slate-200 p-2 text-slate-500 transition-colors duration-150 hover:border-(--accent) hover:text-(--accent) disabled:pointer-events-none disabled:opacity-40 dark:border-slate-700 dark:text-slate-400";

type SaveState = "idle" | "saving" | "saved" | "failed";

// the browser shared by every environment; the theme decides how it looks, the mode how private it is
export default function Browser({
  theme,
  mode,
  onChangeMode,
  lock,
  name,
  dark: darkMode,
  onChangeEnvironment,
  onClearName,
}: BrowserProps) {
  const military = mode === "military";
  const offroad = mode === "offroad";

  // settings always live on this computer; data (tabs, history, bookmarks) only outside military mode
  const settingsStore = useMemo(() => createStore(theme.storagePrefix, true), [theme.storagePrefix]);
  const dataStore = useMemo(() => createStore(theme.storagePrefix, !military), [theme.storagePrefix, military]);

  const { tabs, activeTab, openTab, closeTab, setActiveId, updateTab } = useTabs(dataStore);
  const { dark, toggle } = darkMode;
  const { history, addEntry, clearHistory } = useSearchHistory(dataStore, !military);
  const { bookmarks, isBookmarked, toggleBookmark } = useBookmarks(dataStore);
  const { engine, setEngine } = useSearchEngine(settingsStore);

  // webContents id of each tab's page, for "save offline"
  const pageIds = useRef(new Map<string, number>());
  const [saveState, setSaveState] = useState<SaveState>("idle");

  useEffect(() => {
    const base = theme.name.toLowerCase();
    document.title = activeTab.title !== "new tab" ? `${activeTab.title} — ${base}` : base;
  }, [activeTab.title, theme.name]);

  useEffect(() => {
    setSaveState("idle");
  }, [activeTab.id, activeTab.url]);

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

  function openOfflinePage(page: OfflinePage) {
    updateTab(activeTab.id, { mode: "site", query: "", url: page.fileUrl, title: page.title });
  }

  // the page moved by itself (clicked a link)
  function handleNavigate(tabId: string, url: string) {
    updateTab(tabId, url.startsWith("file:") ? { url } : { url, title: hostnameOf(url) });
  }

  function goHome() {
    updateTab(activeTab.id, { mode: "home", query: "", url: "", title: "new tab" });
  }

  function goHistory() {
    updateTab(activeTab.id, { mode: "history", query: "", url: "", title: "history" });
  }

  function goOffline() {
    updateTab(activeTab.id, { mode: "offline", query: "", url: "", title: "offline pages" });
  }

  function openPrivateTab() {
    openTab("home", true);
  }

  async function savePageOffline() {
    const id = pageIds.current.get(activeTab.id);
    if (id === undefined || !window.electron) return;
    setSaveState("saving");
    const result = await window.electron.offline.save(id);
    setSaveState(result.ok ? "saved" : "failed");
  }

  // websites: military mode and private tabs get their own in-memory session
  const partition = military ? "military" : activeTab.private ? "private" : undefined;
  const canSaveOffline = offroad && activeTab.mode === "site" && /^https?:/i.test(activeTab.url);
  const modeInfo = MODES[mode];

  return (
    <div className={`${theme.className} flex min-h-screen flex-col bg-white dark:bg-slate-900`}>
      <TabBar tabs={tabs} activeId={activeTab.id} onSelect={setActiveId} onClose={closeTab} onNew={() => openTab("home")} />
      <div className="flex items-center justify-center border-b border-slate-100 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex w-full max-w-2xl items-center gap-3">
          <button type="button" onClick={goHome} className="shrink-0">
            <img src={theme.logo} alt="home" className={theme.invertLogoInDark ? "h-6 w-6 dark:invert" : "h-6 w-6"} />
          </button>
          <AddressBar
            value={activeTab.mode === "site" ? (activeTab.url.startsWith("file:") ? activeTab.title : activeTab.url) : activeTab.query}
            history={history}
            allowOnline={!activeTab.private && !military}
            onSearch={runSearch}
            onVisit={runVisit}
          />
          {modeInfo.short && (
            <span
              title={`${modeInfo.label} mode: ${modeInfo.description}`}
              style={{ backgroundColor: modeInfo.color }}
              className="shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold tracking-wide text-white"
            >
              {modeInfo.short}
            </span>
          )}
          {offroad && (
            <>
              <button
                type="button"
                onClick={savePageOffline}
                disabled={!canSaveOffline || saveState === "saving"}
                aria-label="save page offline"
                title={saveState === "failed" ? "couldn't save this page" : "save this page for offline reading"}
                className={toolbarButton}
              >
                {saveState === "saving" ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : saveState === "saved" ? (
                  <Check size={16} />
                ) : (
                  <Download size={16} />
                )}
              </button>
              <button type="button" onClick={goOffline} aria-label="offline pages" title="offline pages" className={toolbarButton}>
                <WifiOff size={16} />
              </button>
            </>
          )}
          {!military && (
            <button type="button" onClick={openPrivateTab} aria-label="private mode" title="private mode" className={toolbarButton}>
              <EyeOff size={16} />
            </button>
          )}
          {!military && (
            <button type="button" onClick={goHistory} aria-label="history" title="history" className={toolbarButton}>
              <History size={16} />
            </button>
          )}
        </div>
      </div>
      {activeTab.mode === "home" && (
        <HomeView
          theme={theme}
          mode={mode}
          onChangeMode={onChangeMode}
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
          mode={mode}
          engine={engine}
          bookmarks={bookmarks}
          isBookmarked={isBookmarked}
          onToggleBookmark={toggleBookmark}
          onResults={saveResults}
          onOpen={runVisit}
          onOpenOffline={goOffline}
        />
      )}
      {activeTab.mode === "history" && <HistoryView history={history} clearHistory={clearHistory} onSearch={runSearch} />}
      {activeTab.mode === "offline" && <OfflineView onOpen={openOfflinePage} />}
      {activeTab.mode === "site" && (
        <SiteFrame
          key={`${activeTab.id}-${partition ?? "default"}`}
          url={activeTab.url}
          partition={partition}
          onNavigate={(url) => handleNavigate(activeTab.id, url)}
          onReady={(id) => pageIds.current.set(activeTab.id, id)}
        />
      )}
    </div>
  );
}
