import { useEffect, useRef, useState } from "react";
import { hideOverlay, onOverlay, overlayAvailable, showOverlay } from "../overlay.ts";
import type { OverlayMenuItem } from "../../electron.d.ts";

export interface MenuEntry {
  item: OverlayMenuItem;
  run: () => void;
}

interface OverlayMenuOptions {
  owner: "menu" | "save" | "site";
  open: boolean;
  entries: MenuEntry[];
  /** where the menu goes, in window coordinates */
  place: () => { x: number; y: number; width: number } | null;
  onClose: () => void;
  /** the button that opened it: a click there is the button's own business */
  button?: React.RefObject<HTMLElement | null>;
  /** stays open after a choice (its entries change instead) */
  keepOpen?: boolean;
  themeClass: string;
  dark: boolean;
}

/**
 * a toolbar menu, drawn in the overlay above the page. the window keeps the keyboard:
 * arrows, home and end move, enter chooses, escape and tab close
 */
export function useOverlayMenu(options: OverlayMenuOptions) {
  const { owner, open, entries, themeClass, dark } = options;
  const [highlighted, setHighlighted] = useState(-1);
  const latest = useRef({ ...options, highlighted });
  latest.current = { ...options, highlighted };

  function pick(index: number) {
    const { entries, keepOpen, onClose } = latest.current;
    const entry = entries[index];
    if (!entry || entry.item.disabled) return;
    if (!keepOpen) {
      onClose();
      hideOverlay(owner);
    }
    entry.run();
  }

  useEffect(() => {
    if (!overlayAvailable()) return;
    return onOverlay(owner, { pick, hover: setHighlighted, dismiss: () => latest.current.onClose() });
  }, []);

  useEffect(() => setHighlighted(-1), [open]);

  const key = JSON.stringify([open, entries.map((e) => e.item), highlighted, themeClass, dark]);
  useEffect(() => {
    if (!open) {
      hideOverlay(owner);
      return;
    }
    const rect = latest.current.place();
    if (rect) showOverlay(owner, { kind: "menu", menu: entries.map((e) => e.item), items: [], highlighted, themeClass, dark }, rect);
  }, [key]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      const { entries, highlighted, onClose } = latest.current;
      const usable = entries.map((e, i) => (e.item.disabled ? -1 : i)).filter((i) => i >= 0);
      const at = usable.indexOf(highlighted);
      const move = (to: number) => setHighlighted(usable[(to + usable.length) % usable.length] ?? -1);
      if (event.key === "ArrowDown") move(at + 1);
      else if (event.key === "ArrowUp") move(at < 0 ? usable.length - 1 : at - 1);
      else if (event.key === "Home") move(0);
      else if (event.key === "End") move(usable.length - 1);
      else if ((event.key === "Enter" || event.key === " ") && at >= 0) pick(highlighted);
      else if (event.key === "Escape") onClose();
      else {
        if (event.key === "Tab") onClose();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
    };
    const onMouse = (event: MouseEvent) => {
      if (event.target instanceof Node && latest.current.button?.current?.contains(event.target)) return;
      latest.current.onClose();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onMouse);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onMouse);
    };
  }, [open]);
}
