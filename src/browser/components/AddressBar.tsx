import { useEffect, useRef, useState } from "react";
import { Globe, Lock, Search, TriangleAlert } from "lucide-react";
import { looksLikeUrl } from "../utils/url.ts";
import { isFjordUrl } from "../utils/fjordUrl.ts";
import { useSuggestionBox } from "../hooks/useSuggestions.ts";
import SuggestionList from "./SuggestionList.tsx";
import { hideOverlay, onOverlay, overlayAvailable, showOverlay } from "../overlay.ts";

interface AddressBarProps {
  value: string;
  security?: "secure" | "mixed" | "insecure" | "internal" | "file" | "error";
  /** opens the site information menu under this button */
  onSiteInfo?: (rect: DOMRect) => void;
  /** page zoom of the tab (1 = 100 %); anything else shows a small button that resets it */
  zoom?: number;
  onResetZoom?: () => void;
  /** theme of the window, so the dropdown (drawn in its own overlay page) looks the same */
  themeClass: string;
  dark: boolean;
}

// the overlay page is a bit wider than the dropdown so its shadow isn't cut off
const OVERLAY_PAD = 12;

export default function AddressBar({ value, security, onSiteInfo, zoom = 1, onResetZoom, themeClass, dark }: AddressBarProps) {
  const zoomed = Math.abs(zoom - 1) > 0.001;
  const [input, setInput] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);
  const box = useSuggestionBox({ input });
  // pages are drawn above the window's html, so the dropdown lives in an overlay on top of them
  const overlay = overlayAvailable();

  useEffect(() => {
    setInput(value);
  }, [value]);

  // ctrl+l and new tabs focus the address bar
  useEffect(
    () =>
      window.electron?.ui?.onFocusAddress(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }),
    [],
  );

  // latest values for the overlay's events
  const latest = useRef(box);
  latest.current = box;

  useEffect(() => {
    if (!overlay) return;
    return onOverlay("address", {
      pick: (index) => {
        const item = latest.current.items[index];
        if (item) latest.current.pick(item);
      },
      hover: (index) => latest.current.setHighlighted(index),
      dismiss: () => latest.current.close(),
    });
  }, [overlay]);

  const overlayKey = JSON.stringify([box.visible, box.items, box.highlighted, themeClass, dark]);
  useEffect(() => {
    if (!overlay) return;
    if (!box.visible) {
      hideOverlay("address");
      return;
    }
    const place = () => {
      const rect = box.containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      showOverlay(
        "address",
        { items: box.items, highlighted: box.highlighted, themeClass, dark },
        { x: rect.left - OVERLAY_PAD, y: rect.bottom, width: rect.width + OVERLAY_PAD * 2 },
      );
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [overlayKey]);

  return (
    <div ref={box.containerRef} className="relative w-full max-w-2xl">
      <form onSubmit={box.handleSubmit}>
        <div className="relative">
          {input === value && onSiteInfo && (security === "secure" || security === "mixed" || security === "insecure") ? (
            <button
              type="button"
              onClick={(event) => onSiteInfo(event.currentTarget.getBoundingClientRect())}
              aria-label={security === "secure" ? "site information, secure connection" : security === "mixed" ? "site information, not fully secure" : "site information, not secure"}
              title={security === "secure" ? "secure connection" : security === "mixed" ? "not fully secure" : "not secure"}
              className={`absolute left-3 top-1/2 z-10 -translate-y-1/2 rounded-full p-1 transition-colors duration-150 hover:bg-slate-100 dark:hover:bg-slate-700 ${security === "secure" ? "text-slate-400 dark:text-slate-500" : "text-amber-600 dark:text-amber-400"}`}
            >
              {security === "secure" ? <Lock size={14} /> : <TriangleAlert size={14} />}
            </button>
          ) : looksLikeUrl(input) || isFjordUrl(input) ? (
            <Globe
              size={16}
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-300 dark:text-slate-500"
            />
          ) : (
            <Search
              size={16}
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-300 dark:text-slate-500"
            />
          )}
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(event) => {
              setInput(event.target.value);
              box.handleTyping();
            }}
            onFocus={(event) => event.target.select()}
            onKeyDown={(event) => {
              // escape with no dropdown: put the page's real address back
              if (event.key === "Escape" && !box.visible) setInput(value);
              box.handleKeyDown(event);
            }}
            spellCheck={false}
            autoComplete="off"
            aria-label="address and search bar"
            placeholder="search or enter website"
            className={`${zoomed ? "pr-20" : "pr-5"} w-full rounded-full border border-slate-200 bg-white py-2.5 pl-10 text-sm text-slate-700 shadow-sm outline-none transition-shadow duration-150 placeholder:text-slate-300 focus:border-(--accent) focus:ring-4 focus:ring-(--accent)/10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500`}
          />
          {zoomed && (
            <button
              type="button"
              onClick={onResetZoom}
              title="zoom, click to reset to 100 %"
              aria-label={`zoom ${Math.round(zoom * 100)} percent, reset`}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full px-2.5 py-1 text-xs tabular-nums text-slate-500 transition-colors duration-150 hover:bg-slate-100 hover:text-(--accent) dark:text-slate-400 dark:hover:bg-slate-700"
            >
              {Math.round(zoom * 100)} %
            </button>
          )}
        </div>
      </form>
      {!overlay && box.visible && (
        <SuggestionList items={box.items} highlighted={box.highlighted} onPick={box.pick} onHover={box.setHighlighted} />
      )}
    </div>
  );
}
