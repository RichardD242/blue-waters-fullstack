import { useEffect, useRef } from "react";
import { Clock, Globe, HardDrive, PanelTop, Search, Star, WifiOff } from "lucide-react";
import type { Suggestion } from "../types.ts";

interface SuggestionListProps {
  items: Suggestion[];
  highlighted: number;
  onPick: (suggestion: Suggestion) => void;
  onHover: (index: number) => void;
  large?: boolean;
  /** in the overlay: scroll inside instead of growing past the window */
  scroll?: boolean;
  /** inline lists (the home page): fit into this many pixels and scroll */
  maxHeight?: number;
}

const ICONS = {
  visit: Globe,
  search: Search,
  device: HardDrive,
  tab: PanelTop,
  bookmark: Star,
  history: Clock,
  page: Globe,
  saved: WifiOff,
} as const;

export default function SuggestionList({ items, highlighted, onPick, onHover, large = false, scroll = false, maxHeight }: SuggestionListProps) {
  const row = large ? "px-5 py-3 text-base" : "px-4 py-2.5 text-sm";
  const list = useRef<HTMLUListElement>(null);

  // arrow keys: keep the highlighted row visible
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [highlighted]);

  return (
    <ul
      ref={list}
      role="listbox"
      style={scroll ? { maxHeight: "calc(100vh - 32px)" } : maxHeight ? { maxHeight } : undefined}
      className={`absolute left-0 right-0 top-full z-20 mt-2 overscroll-contain rounded-2xl border border-slate-200 bg-white text-left shadow-lg dark:border-slate-700 dark:bg-slate-800 ${scroll || maxHeight ? "overflow-y-auto" : "overflow-hidden"}`}
    >
      {items.map((suggestion, index) => {
        const Icon = ICONS[suggestion.type] ?? Search;
        const primary = suggestion.type === "visit" || suggestion.type === "search" || suggestion.type === "device";
        return (
          <li key={`${suggestion.type}-${suggestion.value}-${index}`} role="option" aria-selected={index === highlighted}>
            <button
              type="button"
              data-type={suggestion.type}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onPick(suggestion)}
              onMouseEnter={() => onHover(index)}
              className={
                index === highlighted
                  ? `flex w-full items-center gap-3 bg-slate-50 text-left text-slate-700 dark:bg-slate-700 dark:text-slate-100 ${row}`
                  : `flex w-full items-center gap-3 text-left text-slate-600 dark:text-slate-300 ${row}`
              }
            >
              <Icon size={14} className={`shrink-0 ${primary ? "text-slate-400 dark:text-slate-400" : "text-slate-300 dark:text-slate-500"}`} />
              <span className="truncate">{suggestion.label}</span>
              {suggestion.detail && (
                <span className="ml-auto min-w-0 shrink truncate pl-3 text-xs text-slate-400 dark:text-slate-500">{suggestion.detail}</span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
