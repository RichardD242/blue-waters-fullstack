import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import type { Suggestion } from "../types.ts";
import { dispatchSearch, openSuggestion } from "../search.ts";

export type { Suggestion };

const DELAY_MS = 40;

/** suggestions from this computer only (the main process builds them; nothing goes online) */
function useLocalSuggestions(text: string, enabled: boolean): Suggestion[] {
  // remember which text a result belongs to, so answers for older input are never shown
  const [result, setResult] = useState<{ text: string; items: Suggestion[] }>({ text: "", items: [] });

  useEffect(() => {
    const suggest = window.electron?.suggest;
    if (!enabled || !text || !suggest) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      suggest(text)
        .then((items) => {
          if (!cancelled) setResult({ text, items: Array.isArray(items) ? items : [] });
        })
        .catch(() => {});
    }, DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [text, enabled]);

  return enabled && result.text === text ? result.items : [];
}

/** the address bar and the home search field share this: same suggestions, same keys, same search */
export function useSuggestionBox({ input }: { input: string }) {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const trimmed = input.trim();
  const items = useLocalSuggestions(trimmed, open);
  const visible = open && items.length > 0;
  const active = Math.min(highlighted, Math.max(items.length - 1, 0));

  function pick(suggestion: Suggestion) {
    setOpen(false);
    openSuggestion(suggestion);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!trimmed) return;
    if (visible && items[active]) {
      pick(items[active]);
      return;
    }
    setOpen(false);
    dispatchSearch(trimmed);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!visible) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlighted((active + 1) % items.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlighted((active - 1 + items.length) % items.length);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  }

  /** call from the input's onChange */
  function handleTyping() {
    setHighlighted(0);
    setOpen(true);
  }

  return {
    containerRef,
    items,
    visible,
    highlighted: active,
    setHighlighted,
    pick,
    handleSubmit,
    handleKeyDown,
    handleTyping,
    close: () => setOpen(false),
  };
}
