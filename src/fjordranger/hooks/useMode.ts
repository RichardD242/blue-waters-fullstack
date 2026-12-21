import { useState } from "react";
import { isMode } from "../modes.ts";
import type { Mode } from "../modes.ts";

const STORAGE_KEY = "fjordranger:mode";

export function useMode() {
  const [mode, setModeState] = useState<Mode>(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    return isMode(stored) ? stored : "normal";
  });

  function setMode(next: Mode) {
    if (mode === "military" && next !== "military") {
      // wipe military mode's website session (cookies, cache, site data)
      window.electron?.clearSession("military").catch(() => {});
    }
    localStorage.setItem(STORAGE_KEY, next);
    setModeState(next);
  }

  return { mode, setMode };
}
