import { useEffect, useState } from "react";
import { Plus, X, Globe, Search as SearchIcon, Home as HomeIcon, Clock, EyeOff, WifiOff, Loader2, Settings, Backpack, Map as MapIcon, Volume2, VolumeX } from "lucide-react";
import type { TabState } from "../types.ts";
import { fjordPage } from "../utils/fjordUrl.ts";

interface TabBarProps {
  tabs: TabState[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onNew: () => void;
  /** drag and drop: index = position after the dragged tab is taken out */
  onMove?: (id: string, index: number) => void;
  onMute?: (id: string, muted: boolean) => void;
  /** right click: the main process shows a native menu */
  onMenu?: (id: string) => void;
}

function iconFor(tab: TabState) {
  if (tab.private) return EyeOff;
  const page = fjordPage(tab.url);
  if (page === "search") return SearchIcon;
  if (page === "history") return Clock;
  if (page === "offline" || tab.url.startsWith("file:")) return WifiOff;
  if (page === "packs") return Backpack;
  if (page === "maps") return MapIcon;
  if (page === "settings") return Settings;
  if (page === "home") return HomeIcon;
  return Globe;
}

/** the website's icon; the plain one if the site names an icon it doesn't have */
function Favicon({ src, fallback: Icon }: { src: string; fallback: typeof Globe }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (failed) return <Icon size={13} className="shrink-0" />;
  return <img src={src} alt="" onError={() => setFailed(true)} className="h-[13px] w-[13px] shrink-0 rounded-sm" />;
}

export default function TabBar({ tabs, activeId, onSelect, onClose, onNew, onMove, onMute, onMenu }: TabBarProps) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<{ id: string; after: boolean } | null>(null);

  function finishDrop() {
    if (dragId && dropAt && onMove) {
      const from = tabs.findIndex((t) => t.id === dragId);
      let index = tabs.findIndex((t) => t.id === dropAt.id) + (dropAt.after ? 1 : 0);
      if (from < index) index -= 1;
      if (index !== from) onMove(dragId, index);
    }
    setDragId(null);
    setDropAt(null);
  }

  return (
    <div
      role="tablist"
      className="flex w-full items-center gap-1 overflow-x-auto border-b border-slate-100 bg-slate-50 px-2 pt-2 dark:border-slate-800 dark:bg-slate-900"
    >
      {tabs.map((tab) => {
        const Icon = iconFor(tab);
        const active = tab.id === activeId;
        const pinned = Boolean(tab.pinned);
        const width = pinned ? "w-11 shrink-0 justify-center px-0" : "w-48 min-w-28 shrink px-3";
        const className = tab.private
          ? active
            ? "border border-b-0 border-slate-700 bg-slate-900 text-white"
            : "bg-slate-800 text-slate-300 hover:bg-slate-900"
          : active
          ? "border border-b-0 border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          : "text-slate-400 hover:bg-slate-100 dark:text-slate-500 dark:hover:bg-slate-800/60";
        const closeClassName = tab.private
          ? "ml-1 shrink-0 rounded-full p-0.5 text-slate-500 hover:bg-slate-700 hover:text-white"
          : "ml-1 shrink-0 rounded-full p-0.5 text-slate-300 hover:bg-slate-200 hover:text-slate-600 dark:text-slate-600 dark:hover:bg-slate-700";
        const marker =
          dropAt?.id === tab.id && dragId !== tab.id
            ? dropAt.after
              ? "shadow-[inset_-2px_0_0_var(--accent)]"
              : "shadow-[inset_2px_0_0_var(--accent)]"
            : "";
        const title = tab.private ? "private" : tab.title || "new tab";
        const SoundIcon = tab.muted ? VolumeX : Volume2;

        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            draggable={Boolean(onMove)}
            onClick={() => onSelect(tab.id)}
            // middle-click closes the tab
            onAuxClick={(event) => event.button === 1 && onClose(tab.id)}
            onMouseDown={(event) => event.button === 1 && event.preventDefault()}
            onContextMenu={(event) => {
              if (!onMenu) return;
              event.preventDefault();
              onMenu(tab.id);
            }}
            onDragStart={(event) => {
              setDragId(tab.id);
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", tab.id);
            }}
            onDragOver={(event) => {
              if (!dragId) return;
              const other = tabs.find((t) => t.id === dragId);
              // pinned tabs stay among the pinned ones, the others among the others
              if (Boolean(other?.pinned) !== pinned) return;
              event.preventDefault();
              const rect = event.currentTarget.getBoundingClientRect();
              const after = event.clientX > rect.left + rect.width / 2;
              if (dropAt?.id !== tab.id || dropAt.after !== after) setDropAt({ id: tab.id, after });
            }}
            onDrop={(event) => {
              event.preventDefault();
              finishDrop();
            }}
            onDragEnd={() => {
              setDragId(null);
              setDropAt(null);
            }}
            title={pinned ? title : tab.title || tab.url}
            aria-label={pinned ? `${title}, pinned` : undefined}
            className={`flex items-center gap-2 rounded-t-xl py-2 text-sm transition-colors duration-150 ${width} ${className} ${marker} ${dragId === tab.id ? "opacity-60" : ""}`}
          >
            {tab.loading ? (
              <Loader2 size={13} className="shrink-0 animate-spin" />
            ) : tab.favicon && !tab.private ? (
              <Favicon src={tab.favicon} fallback={Icon} />
            ) : (
              <Icon size={13} className="shrink-0" />
            )}
            {!pinned && <span className="min-w-0 flex-1 truncate text-left">{title}</span>}
            {(tab.audible || tab.muted) && onMute && (
              <span
                role="button"
                tabIndex={-1}
                aria-label={tab.muted ? "unmute tab" : "mute tab"}
                title={tab.muted ? "unmute" : "mute"}
                onClick={(event) => {
                  event.stopPropagation();
                  onMute(tab.id, !tab.muted);
                }}
                className={`shrink-0 rounded-full p-0.5 transition-colors duration-150 hover:bg-slate-200 dark:hover:bg-slate-700 ${pinned ? "-ml-1" : ""} ${tab.muted ? "text-slate-400" : "text-(--accent)"}`}
              >
                <SoundIcon size={12} />
              </span>
            )}
            {!pinned && (
              <span
                role="button"
                tabIndex={-1}
                aria-label="close tab"
                onClick={(event) => {
                  event.stopPropagation();
                  onClose(tab.id);
                }}
                className={closeClassName}
              >
                <X size={12} />
              </span>
            )}
          </button>
        );
      })}
      <button
        type="button"
        onClick={onNew}
        aria-label="new tab"
        title="new tab"
        className="ml-1 flex shrink-0 items-center justify-center rounded-full p-1.5 text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-(--accent) dark:text-slate-500 dark:hover:bg-slate-800"
      >
        <Plus size={16} />
      </button>
    </div>
  );
}
