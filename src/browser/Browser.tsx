import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { History, EyeOff, Download, Check, WifiOff, Loader2, Home, ArrowLeft, ArrowRight, RotateCw, X } from "lucide-react";
import TabBar from "./components/TabBar.tsx";
import AddressBar from "./components/AddressBar.tsx";
import { useSearchHistory } from "./hooks/useSearchHistory.ts";
import { addressFor, searchAddress } from "./utils/fjordUrl.ts";
import type { BrowserTheme } from "./theme.ts";
import type { TabsSnapshot } from "../electron.d.ts";
import { useDarkMode } from "../fjordranger/hooks/useDarkMode.ts";
import type { Mode } from "../fjordranger/modes.ts";

interface BrowserProps {
  theme: BrowserTheme;
  mode: Mode;
}

const toolbarButton =
  "shrink-0 rounded-full border border-slate-200 p-2 text-slate-500 transition-colors duration-150 hover:border-(--accent) hover:text-(--accent) disabled:pointer-events-none disabled:opacity-40 dark:border-slate-700 dark:text-slate-400";

type SaveState = "idle" | "saving" | "saved" | "failed";

// The window's part of the browser ("chrome"): tab bar + toolbar. The page area below is empty;
// the main process puts the active tab's real Chromium page exactly over it.
export default function Browser({ theme, mode }: BrowserProps) {
  const military = mode === "military";
  const offroad = mode === "offroad";
  const api = window.electron?.tabs;
  const { dark } = useDarkMode();
  const { history, addEntry } = useSearchHistory();
  const [snapshot, setSnapshot] = useState<TabsSnapshot>({ activeId: null, tabs: [] });
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const pageArea = useRef<HTMLDivElement>(null);

  const active = snapshot.tabs.find((tab) => tab.id === snapshot.activeId) ?? null;

  useEffect(() => {
    if (!api) return;
    api.get().then((state) => state && setSnapshot(state));
    return api.onState(setSnapshot);
  }, [api]);

  // tell the main process where the page goes
  useLayoutEffect(() => {
    const node = pageArea.current;
    if (!node || !api) return;
    const report = () => {
      const rect = node.getBoundingClientRect();
      api.setBounds({ x: rect.left, y: rect.top, width: rect.width, height: rect.height });
    };
    report();
    const observer = new ResizeObserver(report);
    observer.observe(node);
    window.addEventListener("resize", report);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", report);
    };
  }, [api]);

  useEffect(() => {
    const base = theme.name.toLowerCase();
    const title = active?.title && active.title !== "new tab" ? active.title : "";
    document.title = title ? `${title} — ${base}` : base;
  }, [active?.title, theme.name]);

  useEffect(() => {
    setSaveState("idle");
  }, [active?.id, active?.url]);

  function runSearch(query: string) {
    const trimmed = query.trim();
    if (!trimmed) return;
    addEntry(trimmed); // the main process skips this for private tabs and military mode
    api?.navigate(searchAddress(trimmed));
  }

  function runVisit(url: string) {
    api?.navigate(url);
  }

  async function savePageOffline() {
    if (!api) return;
    setSaveState("saving");
    const result = await api.saveOffline();
    setSaveState(result.ok ? "saved" : "failed");
  }

  const canSaveOffline = offroad && Boolean(active && /^https?:/i.test(active.url));

  return (
    <div className={`${theme.className} ${theme.forceDark ? "dark" : ""} flex h-screen flex-col bg-white dark:bg-slate-900`}>
      <TabBar
        tabs={snapshot.tabs}
        activeId={snapshot.activeId}
        onSelect={(id) => api?.activate(id)}
        onClose={(id) => api?.close(id)}
        onNew={() => api?.create()}
      />
      <div className="flex items-center justify-center border-b border-slate-100 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex w-full max-w-3xl items-center gap-3">
          <button
            type="button"
            onClick={() => runVisit("fjord://home")}
            aria-label="home"
            className="shrink-0 text-slate-300 transition-colors duration-150 hover:text-(--accent)"
          >
            {theme.logo ? (
              <img src={theme.logo} alt="home" className={theme.invertLogoInDark ? "h-6 w-6 dark:invert" : "h-6 w-6"} />
            ) : (
              <Home size={20} />
            )}
          </button>
          <button type="button" onClick={() => api?.back()} disabled={!active?.canGoBack} aria-label="back" title="back" className={toolbarButton}>
            <ArrowLeft size={16} />
          </button>
          <button
            type="button"
            onClick={() => api?.forward()}
            disabled={!active?.canGoForward}
            aria-label="forward"
            title="forward"
            className={toolbarButton}
          >
            <ArrowRight size={16} />
          </button>
          {active?.loading ? (
            <button type="button" onClick={() => api?.stop()} aria-label="stop" title="stop" className={toolbarButton}>
              <X size={16} />
            </button>
          ) : (
            <button type="button" onClick={() => api?.reload()} disabled={!active} aria-label="reload" title="reload" className={toolbarButton}>
              <RotateCw size={16} />
            </button>
          )}
          <AddressBar
            value={addressFor(active)}
            history={history}
            allowOnline={!active?.private && !military}
            onSearch={runSearch}
            onVisit={runVisit}
            themeClass={`${theme.className} ${theme.forceDark ? "dark" : ""}`}
            dark={dark || theme.forceDark}
          />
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
              <button type="button" onClick={() => runVisit("fjord://offline")} aria-label="offline pages" title="offline pages" className={toolbarButton}>
                <WifiOff size={16} />
              </button>
            </>
          )}
          {!military && (
            <button type="button" onClick={() => api?.create({ private: true })} aria-label="private mode" title="private mode" className={toolbarButton}>
              <EyeOff size={16} />
            </button>
          )}
          {!military && (
            <button type="button" onClick={() => runVisit("fjord://history")} aria-label="history" title="history" className={toolbarButton}>
              <History size={16} />
            </button>
          )}
        </div>
      </div>
      {/* the active tab's page is drawn here by the main process */}
      <div ref={pageArea} className="min-h-0 flex-1" />
    </div>
  );
}
