// App state lives in the main process (app.json). Every renderer (the window and every fjord:// page)
// keeps a copy that the main process updates with "app:changed", so theme, dark mode, mode and name
// change everywhere at once.
import { useSyncExternalStore } from "react";
import type { AppPatch, AppState } from "../electron.d.ts";

const FALLBACK: AppState = {
  name: null,
  hasName: false,
  environment: null,
  mode: "normal",
  dark: window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false,
  hasPasscode: false,
  locked: false,
};

let state: AppState = FALLBACK;
const listeners = new Set<() => void>();

function setState(next: AppState) {
  state = next;
  document.documentElement.classList.toggle("dark", next.dark);
  listeners.forEach((listener) => listener());
}

/** call once before rendering */
export async function initAppState() {
  const bridge = window.electron;
  if (!bridge) {
    setState(FALLBACK);
    return;
  }
  setState(await bridge.app.get());
  bridge.app.onChanged(setState);
}

export function useAppState(): AppState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

/** browser-only dev (no electron): keep changes in memory so the ui still works */
function localPatch(patch: AppPatch) {
  const next = { ...state, ...patch };
  setState({ ...next, hasName: next.name !== null });
}

export const appActions = {
  set: async (patch: AppPatch) => (window.electron ? setState(await window.electron.app.set(patch)) : localPatch(patch)),
  lock: () => window.electron?.app.lock(),
  unlock: async (pin: string) => (await window.electron?.app.unlock?.(pin)) ?? false,
  setPasscode: (pin: string) => window.electron?.app.setPasscode(pin),
  removePasscode: () => window.electron?.app.removePasscode(),
  clearAll: () => window.electron?.app.clearAll(),
};

// ---------- one-time move of the old localStorage data to the main process ----------

const OLD_PREFIXES = ["bluewaters:", "whitehighlands:", "offroad:", "fjordranger:", "military:"];

/** runs in the window only: hands the old keys to the main process once, then removes them */
export async function migrateLocalStorage() {
  const migrate = window.electron?.app.migrate;
  if (!migrate) return;
  const data: Record<string, string> = {};
  try {
    for (const key of Object.keys(localStorage)) {
      if (OLD_PREFIXES.some((prefix) => key.startsWith(prefix))) data[key] = localStorage.getItem(key) ?? "";
    }
  } catch {
    return;
  }
  await migrate(data);
  for (const key of Object.keys(data)) localStorage.removeItem(key);
}
