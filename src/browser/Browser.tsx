import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  History,
  EyeOff,
  HardDriveDownload,
  Check,
  WifiOff,
  Loader2,
  Home,
  ArrowLeft,
  ArrowRight,
  RotateCw,
  X,
  Star,
  Download,
  ChevronDown,
  AlertTriangle,
  Globe,
} from "lucide-react";
import TabBar from "./components/TabBar.tsx";
import AddressBar from "./components/AddressBar.tsx";
import FindBar from "./components/FindBar.tsx";
import { addressFor } from "./utils/fjordUrl.ts";
import { describeLoadError } from "./utils/pageErrors.ts";
import { useOverlayMenu } from "./hooks/useOverlayMenu.ts";
import type { MenuEntry } from "./hooks/useOverlayMenu.ts";
import type { BrowserTheme } from "./theme.ts";
import type { Bookmark, DownloadItem } from "./types.ts";
import type { PackName, SaveResult, TabsSnapshot } from "../electron.d.ts";
import { useDarkMode } from "../fjordranger/hooks/useDarkMode.ts";
import { useEnvironment } from "../fjordranger/hooks/useEnvironment.ts";
import { useMode } from "../fjordranger/hooks/useMode.ts";
import { ENVIRONMENTS } from "../fjordranger/environments.ts";
import type { EnvironmentId } from "../fjordranger/environments.ts";
import { MODES } from "../fjordranger/modes.ts";
import type { Mode } from "../fjordranger/modes.ts";

interface BrowserProps {
  theme: BrowserTheme;
  mode: Mode;
}

const toolbarButton =
  "shrink-0 rounded-full border border-slate-200 p-2 text-slate-500 transition-colors duration-150 hover:border-(--accent) hover:text-(--accent) focus-visible:outline-2 focus-visible:outline-(--accent) disabled:pointer-events-none disabled:opacity-40 dark:border-slate-700 dark:text-slate-400";

/** one line under the toolbar about something that just happened in this tab, and what can be done next */
interface Notice {
  text: string;
  failed?: boolean;
  action?: { label: string; run: () => void };
}
const NOTICE_MS = 8000;
const MAX_PACKS_IN_MENU = 8;
const barLink = "shrink-0 rounded text-(--accent) hover:underline focus-visible:outline-2 focus-visible:outline-(--accent)";
const MENU_WIDTH = 260;
const ENV_ORDER: EnvironmentId[] = ["blue-waters", "white-highlands"];
const MODE_ORDER: Mode[] = ["normal", "military", "offroad"];

function shortDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

// The window's part of the browser ("chrome"): tab bar + toolbar. The page area below is empty;
// the main process puts the active tab's real Chromium page exactly over it.
export default function Browser({ theme, mode }: BrowserProps) {
  const military = mode === "military";
  const offroad = mode === "offroad";
  const api = window.electron?.tabs;
  const { dark } = useDarkMode();
  const env = useEnvironment();
  const { setMode } = useMode();
  const [snapshot, setSnapshot] = useState<TabsSnapshot>({ activeId: null, tabs: [] });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [downloads, setDownloads] = useState<DownloadItem[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [siteMenu, setSiteMenu] = useState<{ rect: DOMRect; items: MenuEntry[] } | null>(null);
  const [packs, setPacks] = useState<PackName[]>([]);
  const [saveMenuOpen, setSaveMenuOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findFocus, setFindFocus] = useState(0);
  const [findStep, setFindStep] = useState({ n: 0, delta: 1 });
  const saveButton = useRef<HTMLButtonElement>(null);
  const pageArea = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);

  const active = snapshot.tabs.find((tab) => tab.id === snapshot.activeId) ?? null;
  const themeClass = `${theme.className} ${theme.forceDark ? "dark" : ""}`;

  useEffect(() => {
    if (!api) return;
    api.get().then((state) => state && setSnapshot(state));
    return api.onState(setSnapshot);
  }, [api]);

  // bookmarks (for the star) and downloads (for the button)
  useEffect(() => {
    const b = window.electron?.bookmarks;
    if (!b) return;
    const load = () => b.get().then(setBookmarks);
    load();
    return b.onChanged((change) => change.kind === "bookmarks" && load());
  }, []);
  useEffect(() => {
    const d = window.electron?.downloads;
    if (!d) return;
    d.get().then(setDownloads);
    return d.onChanged(setDownloads);
  }, []);

  // trip packs, for the save menu
  useEffect(() => {
    const p = window.electron?.packs;
    if (!p?.names) return;
    const load = () => p.names!().then(setPacks);
    load();
    return p.onChanged((change) => change.kind === "packs" && load());
  }, []);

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
    setSaving(false);
    setNotice(null);
  }, [active?.id, active?.url]);
  // good news goes away by itself; what went wrong stays until it's read
  useEffect(() => {
    if (!notice || notice.failed) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  // ctrl+f, f3 and escape arrive from the main process (they work while the page has focus)
  useEffect(
    () =>
      window.electron?.ui?.onFind?.((command) => {
        if (command.open === true) {
          setFindOpen(true);
          setFindFocus((n) => n + 1);
        } else if (command.open === false) setFindOpen(false);
        else if (command.step) setFindStep((s) => ({ n: s.n + 1, delta: command.step! }));
      }),
    [],
  );
  useEffect(() => setFindOpen(false), [active?.id]);

  // "save page offline" from the page's right-click menu
  const activeIdRef = useRef(active?.id);
  activeIdRef.current = active?.id;
  useEffect(() => {
    const ui = window.electron?.ui;
    const here = (info: { id: string }) => info.id === activeIdRef.current;
    const off = [
      ui?.onSaving?.((info) => here(info) && setSaving(true)),
      ui?.onSaved?.((info) => {
        if (!here(info)) return;
        setSaving(false);
        showSaved.current(info.ok ? { ok: true } : info);
      }),
      ui?.onNotice?.((info) => here(info) && setNotice({ text: info.text, action: { label: info.label, run: () => api?.showPage(info.url) } })),
      // ctrl+s, also while the page has the keyboard
      ui?.onSaveMenu?.(() => {
        if (!saveButton.current || saveButton.current.disabled) return;
        saveButton.current.focus();
        setSaveMenuOpen(true);
      }),
    ];
    return () => off.forEach((stop) => stop?.());
  }, []);

  function go(url: string) {
    api?.navigate(url);
  }

  /** says what a save did. target: a trip pack's id, "new", or nothing for the library */
  function reportSave(result: SaveResult, target?: string) {
    if (!result.ok) setNotice({ text: result.error, failed: true, action: { label: "try again", run: () => savePage(target) } });
    else if (result.pack) {
      const { id, name } = result.pack;
      setNotice({ text: `saved offline in ${name}`, action: { label: "open trip pack", run: () => api?.showPage(`fjord://packs/${id}`) } });
    } else setNotice({ text: "saved to the offline library", action: { label: "add to a trip pack", run: () => setSaveMenuOpen(true) } });
  }
  const showSaved = useRef(reportSave);
  showSaved.current = reportSave;

  async function savePage(target?: string) {
    if (!api) return;
    const tabId = active?.id;
    setSaving(true);
    setNotice(null);
    const result = await api.saveOffline(target);
    if (tabId !== activeIdRef.current) return; // it's saved; the tab in view is another one by now
    setSaving(false);
    reportSave(result, target);
  }

  const webPage = Boolean(active && /^https?:/i.test(active.url));
  // private pages are never saved
  const canSave = webPage && !active!.private && !military;
  const savedId = canSave ? active!.saved ?? null : null;
  const starred = webPage && bookmarks.some((b) => b.url === active!.url);
  // a private session's downloads only show while a private tab is active
  const visibleDownloads = downloads.filter((d) => !d.private || active?.private);
  const busyDownloads = visibleDownloads.filter((d) => d.state === "progressing").length;

  // ---------- the browser menu: environments, modes, and fjord ranger's pages ----------

  const menu: MenuEntry[] = [
    ...ENV_ORDER.map((id, i) => ({
      item: { label: ENVIRONMENTS[id].name, section: i === 0 ? "environment" : undefined, checked: env.environment?.id === id },
      run: () => env.choose(id),
    })),
    ...MODE_ORDER.map((id, i) => ({
      item: { label: MODES[id].label, section: i === 0 ? "mode" : undefined, checked: mode === id },
      run: () => setMode(id),
    })),
    { item: { label: "trip packs", section: "go to" }, run: () => go("fjord://packs") },
    { item: { label: "offline library" }, run: () => go("fjord://offline") },
    { item: { label: "maps" }, run: () => go("fjord://maps") },
    { item: { label: "bookmarks" }, run: () => go("fjord://bookmarks") },
    { item: { label: "history" }, run: () => go("fjord://history") },
    { item: { label: "downloads" }, run: () => go("fjord://downloads") },
    { item: { label: "reopen closed tab", disabled: !snapshot.canReopen }, run: () => api?.reopen() },
    { item: { label: "settings" }, run: () => go("fjord://settings") },
    { item: { label: "about" }, run: () => go("fjord://about") },
  ];
  const under = (button: HTMLElement | null) => {
    const rect = button?.getBoundingClientRect();
    return rect ? { x: rect.right - MENU_WIDTH - 12, y: rect.bottom, width: MENU_WIDTH + 24 } : null;
  };
  const menuLook = { themeClass, dark: dark || theme.forceDark };
  useOverlayMenu({ owner: "menu", open: menuOpen, entries: menu, place: () => under(menuButton.current), onClose: () => setMenuOpen(false), button: menuButton, ...menuLook });

  // ---------- the save menu: this page, a trip pack, or several open tabs at once ----------

  const openTabs = snapshot.tabs.filter((t) => !t.private && /^https?:/i.test(t.url)).length;
  const saveMenu: MenuEntry[] = [
    ...(savedId
      ? [
          { item: { label: "open the saved copy", section: "this page is saved" }, run: () => window.electron?.openSuggestion({ type: "saved", label: "", value: savedId }) },
          { item: { label: "save it again as it is now" }, run: () => savePage() },
        ]
      : [{ item: { label: "save this page offline", disabled: !canSave }, run: () => savePage() }]),
    ...packs.slice(0, MAX_PACKS_IN_MENU).map((pack, i) => {
      const there = Boolean(savedId && pack.items.includes(savedId));
      return {
        item: { label: pack.name, section: i === 0 ? "save this page in a trip pack" : undefined, checked: there, disabled: !canSave || there },
        run: () => savePage(pack.id),
      };
    }),
    { item: { label: "a new trip pack", section: packs.length === 0 ? "save this page in a trip pack" : undefined, disabled: !canSave }, run: () => savePage("new") },
    {
      item: { label: openTabs ? "choose open tabs to save" : "no open websites to save", section: "several pages at once", disabled: openTabs === 0 },
      run: () => api?.showPage("fjord://packs?save=tabs"),
    },
  ];
  useOverlayMenu({ owner: "save", open: saveMenuOpen, entries: saveMenu, place: () => under(saveButton.current), onClose: () => setSaveMenuOpen(false), button: saveButton, ...menuLook });

  // ---------- site information: the real address, the connection, and what the site may use ----------

  const PERMISSION_LABEL: Record<string, string> = { camera: "camera", microphone: "microphone", location: "location", notifications: "notifications" };
  const NEXT_STATE = { ask: "allow", allow: "block", block: "ask" } as const;
  async function openSiteInfo(rect: DOMRect) {
    const info = await window.electron?.site?.info();
    if (!info) return;
    const items: MenuEntry[] = [
      { item: { label: info.host || "this page", disabled: true }, run: () => {} },
      {
        item: {
          label:
            info.security === "secure"
              ? "secure connection"
              : info.security === "mixed"
              ? "not fully secure: parts of this page load without encryption"
              : "not secure: what you send here can be read on the network",
          disabled: true,
        },
        run: () => {},
      },
    ];
    if (info.privateSession) items.push({ item: { label: "private: every permission is blocked", section: "permissions", disabled: true }, run: () => {} });
    info.permissions.forEach((p, i) =>
      items.push({
        item: { label: `${PERMISSION_LABEL[p.name]}: ${p.state}`, section: i === 0 ? "permissions, click to change" : undefined },
        run: async () => {
          await window.electron?.site?.setPermission(p.name, NEXT_STATE[p.state]);
          openSiteInfo(rect);
        },
      }),
    );
    setSiteMenu({ rect, items });
  }
  useOverlayMenu({
    owner: "site",
    open: Boolean(siteMenu),
    entries: siteMenu?.items ?? [],
    place: () => siteMenu && { x: siteMenu.rect.left - 12, y: siteMenu.rect.bottom + 4, width: 340 },
    onClose: () => setSiteMenu(null),
    keepOpen: true,
    ...menuLook,
  });
  useEffect(() => setSiteMenu(null), [active?.id, active?.url]);

  const MenuIcon = military ? EyeOff : offroad ? WifiOff : null;

  // ---------- what the page area shows when there's no page to show ----------

  const loadError = active?.error ? describeLoadError(active.error.code, active.error.url) : null;
  // a web search that couldn't load: the same words can still be searched on this computer
  const failedSearch = (() => {
    if (!active?.error) return "";
    try {
      const u = new URL(active.error.url);
      const provider = /(^|\.)google\.[a-z.]+$|(^|\.)duckduckgo\.com$|^search\.brave\.com$/.test(u.hostname);
      return provider ? (u.searchParams.get("q") ?? "").trim() : "";
    } catch {
      return "";
    }
  })();

  return (
    <div className={`${themeClass} flex h-screen flex-col bg-white dark:bg-slate-900`}>
      <TabBar
        tabs={snapshot.tabs}
        activeId={snapshot.activeId}
        onSelect={(id) => api?.activate(id)}
        onClose={(id) => api?.close(id)}
        onNew={() => api?.create()}
        onMove={(id, index) => api?.move?.(id, index)}
        onMute={(id, muted) => api?.mute?.(id, muted)}
        onMenu={(id) => api?.menu?.(id)}
      />
      <div className="flex items-center justify-center border-b border-slate-100 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex w-full max-w-3xl items-center gap-3">
          <button
            type="button"
            onClick={() => go("fjord://home")}
            aria-label="home"
            title="home"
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
            security={active?.security}
            onSiteInfo={openSiteInfo}
            zoom={active?.zoom ?? 1}
            onResetZoom={() => api?.zoom?.(0)}
            themeClass={themeClass}
            dark={dark || theme.forceDark}
          />
          {!military && (
            <button
              type="button"
              onClick={() => active && window.electron?.bookmarks?.toggle({ title: active.title || active.url, url: active.url, description: "" })}
              disabled={!webPage}
              aria-label={starred ? "remove bookmark" : "bookmark this page"}
              aria-pressed={starred}
              title={starred ? "remove bookmark" : "bookmark this page"}
              className={starred ? `${toolbarButton} border-(--accent) text-(--accent) dark:border-(--accent) dark:text-(--accent)` : toolbarButton}
            >
              <Star size={16} fill={starred ? "currentColor" : "none"} />
            </button>
          )}
          {!military && (
            <button
              ref={saveButton}
              type="button"
              onClick={() => setSaveMenuOpen((open) => !open)}
              aria-haspopup="menu"
              aria-expanded={saveMenuOpen}
              disabled={saving || active?.private}
              aria-label={saving ? "saving this page" : savedId ? "saved offline" : "save offline"}
              title={active?.private ? "private pages are never saved" : saving ? "saving this page" : savedId ? "saved offline (ctrl+s)" : "save offline (ctrl+s)"}
              className={savedId ? `${toolbarButton} border-(--accent) text-(--accent) dark:border-(--accent) dark:text-(--accent)` : toolbarButton}
            >
              {saving ? <Loader2 size={16} className="animate-spin" /> : savedId ? <Check size={16} /> : <HardDriveDownload size={16} />}
            </button>
          )}
          {offroad && (
            <button
              type="button"
              onClick={() => go("fjord://atlas")}
              aria-label="Fjord Atlas"
              aria-current={active && /^fjord:\/\/atlas(?=$|[/?#])/i.test(active.url) ? "page" : undefined}
              title="Fjord Atlas"
              className={toolbarButton}
            >
              <Globe size={16} />
            </button>
          )}
          {visibleDownloads.length > 0 && (
            <button
              type="button"
              onClick={() => go("fjord://downloads")}
              aria-label={busyDownloads ? `downloads, ${busyDownloads} in progress` : "downloads"}
              title={busyDownloads ? `${busyDownloads} downloading` : "downloads"}
              className={`${toolbarButton} relative`}
            >
              <Download size={16} />
              {busyDownloads > 0 && <span className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-(--accent)" />}
            </button>
          )}
          {!military && (
            <button type="button" onClick={() => api?.create({ private: true })} aria-label="new private tab" title="new private tab" className={toolbarButton}>
              <EyeOff size={16} />
            </button>
          )}
          {!military && (
            <button type="button" onClick={() => go("fjord://history")} aria-label="history" title="history" className={toolbarButton}>
              <History size={16} />
            </button>
          )}
          <button
            ref={menuButton}
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label={`menu, ${env.environment?.name ?? ""}${mode !== "normal" ? `, ${MODES[mode].label.toLowerCase()} mode` : ""}`}
            title={`${env.environment?.name ?? ""}${mode !== "normal" ? `, ${MODES[mode].label.toLowerCase()} mode` : ""}`}
            className={`${toolbarButton} flex items-center gap-1 pl-2.5 pr-2`}
          >
            {MenuIcon ? (
              <MenuIcon size={16} />
            ) : (
              <img src={theme.logo ?? ""} alt="" className={theme.invertLogoInDark ? "h-4 w-4 dark:invert" : "h-4 w-4"} />
            )}
            <ChevronDown size={14} />
          </button>
        </div>
      </div>

      {findOpen && active && <FindBar tabId={active.id} focusKey={findFocus} step={findStep} onClose={() => setFindOpen(false)} />}

      {notice && (
        <div role="status" className="flex items-center justify-center gap-3 border-b border-slate-100 bg-slate-50 px-4 py-1.5 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
          {notice.failed ? <AlertTriangle size={14} className="shrink-0 text-amber-600 dark:text-amber-400" /> : <Check size={14} className="shrink-0" />}
          <span className="truncate">{notice.text}</span>
          {notice.action && (
            <button
              type="button"
              onClick={() => {
                const { run } = notice.action!;
                setNotice(null);
                run();
              }}
              className={barLink}
            >
              {notice.action.label}
            </button>
          )}
          <button type="button" onClick={() => setNotice(null)} aria-label="close this message" className="shrink-0 rounded-full p-0.5 text-slate-400 hover:text-(--accent) focus-visible:outline-2 focus-visible:outline-(--accent)">
            <X size={14} />
          </button>
        </div>
      )}

      {active?.offline && (
        <div className="flex items-center justify-center gap-3 border-b border-slate-100 bg-slate-50 px-4 py-1.5 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
          <WifiOff size={14} className="shrink-0" />
          <span className="truncate">
            offline copy, saved {shortDate(active.offline.savedAt)}
            {active.offline.sourceUrl && <> from {new URL(active.offline.sourceUrl).hostname.replace(/^www\./, "")}</>}
          </span>
          {active.offline.kind === "page" && (
            <button type="button" onClick={() => go(`fjord://offline/${active.offline!.id}`)} className={barLink}>
              reading view
            </button>
          )}
          {active.offline.sourceUrl && navigator.onLine && (
            <button type="button" onClick={() => go(active.offline!.sourceUrl)} className={barLink}>
              open the live page
            </button>
          )}
        </div>
      )}

      {/* the active tab's page is drawn here by the main process */}
      <div ref={pageArea} className="relative min-h-0 flex-1">
        {(loadError || active?.crashed) && (
          <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
            {loadError?.offline ? <WifiOff size={26} className="text-slate-400" /> : <AlertTriangle size={26} className="text-slate-400" />}
            <h1 className="font-serif text-3xl text-slate-800 dark:text-slate-100">
              {active?.crashed ? "this tab stopped working" : loadError!.title}
            </h1>
            <p className="max-w-md text-slate-500 dark:text-slate-400">
              {active?.crashed ? "the page crashed. reloading usually helps." : loadError!.detail}
            </p>
            {/* the page was saved before: that copy works without the website */}
            {loadError && active?.saved && (
              <button
                type="button"
                onClick={() => window.electron?.openSuggestion({ type: "saved", label: "", value: active.saved! })}
                className="rounded-full bg-(--accent) px-5 py-2 text-sm font-medium text-(--accent-contrast) transition-colors duration-150 hover:bg-(--accent-hover)"
              >
                open your saved copy
              </button>
            )}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => api?.reload()}
                className={
                  loadError && active?.saved
                    ? "rounded-full border border-slate-200 px-5 py-2 text-sm text-slate-600 transition-colors duration-150 hover:border-(--accent) hover:text-(--accent) dark:border-slate-700 dark:text-slate-300"
                    : "rounded-full bg-(--accent) px-5 py-2 text-sm font-medium text-(--accent-contrast) transition-colors duration-150 hover:bg-(--accent-hover)"
                }
              >
                {active?.crashed ? "reload" : "try again"}
              </button>
              {failedSearch && (
                <button
                  type="button"
                  onClick={() => go(`fjord://search?${new URLSearchParams({ q: failedSearch })}`)}
                  className="rounded-full border border-slate-200 px-5 py-2 text-sm text-slate-600 transition-colors duration-150 hover:border-(--accent) hover:text-(--accent) dark:border-slate-700 dark:text-slate-300"
                >
                  search on this device instead
                </button>
              )}
              {loadError?.offline && !failedSearch && (
                <button
                  type="button"
                  onClick={() => go("fjord://offline")}
                  className="rounded-full border border-slate-200 px-5 py-2 text-sm text-slate-600 transition-colors duration-150 hover:border-(--accent) hover:text-(--accent) dark:border-slate-700 dark:text-slate-300"
                >
                  open the offline library
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
