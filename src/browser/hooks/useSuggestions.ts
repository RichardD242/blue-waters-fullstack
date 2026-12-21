import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { hostnameOf, looksLikeUrl, normalizeUrl } from "../utils/url.ts";
import { isFjordUrl } from "../utils/fjordUrl.ts";

export interface Suggestion {
  type: "visit" | "search" | "history" | "online";
  label: string;
  value: string;
}

const ONLINE_DELAY_MS = 150;
const HISTORY_LIMIT = 5;

/**
 * Local history matches right away, plus online suggestions (your search source, via the
 * Electron main process) 150 ms after the last keystroke. Private tabs and military mode never go online.
 */
function useOnlineSuggestions(text: string, enabled: boolean): string[] {
  // remember which text a result belongs to, so answers for older input are never shown
  const [result, setResult] = useState<{ text: string; items: string[] }>({ text: "", items: [] });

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
    }, ONLINE_DELAY_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [text, enabled]);

  return enabled && result.text === text ? result.items : [];
}

interface SuggestionBoxOptions {
  input: string;
  history: string[];
  allowOnline: boolean;
  onSearch: (query: string) => void;
  onVisit: (url: string) => void;
}

export function useSuggestionBox({ input, history, allowOnline, onSearch, onVisit }: SuggestionBoxOptions) {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const trimmed = input.trim();
  const lower = trimmed.toLowerCase();
  const online = useOnlineSuggestions(trimmed, open && allowOnline);

  const items: Suggestion[] = [];
  if (trimmed) {
    items.push(
      isFjordUrl(trimmed)
        ? { type: "visit", label: `open ${trimmed.toLowerCase()}`, value: trimmed }
        : looksLikeUrl(trimmed)
        ? { type: "visit", label: `visit ${hostnameOf(trimmed)}`, value: trimmed }
        : { type: "search", label: `search for "${trimmed}"`, value: trimmed },
    );

    const seen = new Set([lower]);
    for (const entry of history) {
      if (items.length > HISTORY_LIMIT) break;
      const key = entry.toLowerCase();
      if (key.includes(lower) && !seen.has(key)) {
        seen.add(key);
        items.push({ type: "history", label: entry, value: entry });
      }
    }
    for (const entry of online) {
      const key = entry.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        items.push({ type: "online", label: entry, value: entry });
      }
    }
  }

  const visible = open && items.length > 0;
  const active = Math.min(highlighted, items.length - 1);

  function go(value: string) {
    setOpen(false);
    if (isFjordUrl(value)) {
      onVisit(value.trim());
    } else if (looksLikeUrl(value)) {
      onVisit(normalizeUrl(value));
    } else {
      onSearch(value.trim());
    }
  }

  function pick(suggestion: Suggestion) {
    go(suggestion.value);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!trimmed) return;
    if (visible && items[active]) {
      pick(items[active]);
      return;
    }
    go(trimmed);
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

  function close() {
    setOpen(false);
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
    close,
  };
}
