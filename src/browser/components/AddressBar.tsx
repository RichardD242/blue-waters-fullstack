import { useEffect, useRef, useState } from "react";
import { Globe, Search } from "lucide-react";
import { looksLikeUrl } from "../utils/url.ts";
import { isFjordUrl } from "../utils/fjordUrl.ts";
import { useSuggestionBox } from "../hooks/useSuggestions.ts";
import SuggestionList from "./SuggestionList.tsx";

interface AddressBarProps {
  value: string;
  /** theme of the window, so the dropdown (drawn in its own overlay page) looks the same */
  themeClass: string;
  dark: boolean;
}

// the overlay page is a bit wider than the dropdown so its shadow isn't cut off
const OVERLAY_PAD = 12;

export default function AddressBar({ value, themeClass, dark }: AddressBarProps) {
  const [input, setInput] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);
  const box = useSuggestionBox({ input });
  // pages are drawn above the window's html, so the dropdown lives in an overlay on top of them
  const overlay = window.electron?.suggestionsOverlay?.show ? window.electron.suggestionsOverlay : null;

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
    const offPick = overlay.onPicked?.((index) => {
      const item = latest.current.items[index];
      if (item) latest.current.pick(item);
    });
    const offHover = overlay.onHovered?.((index) => latest.current.setHighlighted(index));
    const offDismiss = overlay.onDismiss?.(() => latest.current.close());
    return () => {
      offPick?.();
      offHover?.();
      offDismiss?.();
      overlay.hide?.();
    };
  }, [overlay]);

  const overlayKey = JSON.stringify([box.visible, box.items, box.highlighted, themeClass, dark]);
  useEffect(() => {
    if (!overlay) return;
    if (!box.visible) {
      overlay.hide?.();
      return;
    }
    const place = () => {
      const rect = box.containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      overlay.show?.(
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
          {looksLikeUrl(input) || isFjordUrl(input) ? (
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
            className="w-full rounded-full border border-slate-200 bg-white py-2.5 pl-10 pr-5 text-sm text-slate-700 shadow-sm outline-none transition-shadow duration-150 placeholder:text-slate-300 focus:border-(--accent) focus:ring-4 focus:ring-(--accent)/10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
        </div>
      </form>
      {!overlay && box.visible && (
        <SuggestionList items={box.items} highlighted={box.highlighted} onPick={box.pick} onHover={box.setHighlighted} />
      )}
    </div>
  );
}
