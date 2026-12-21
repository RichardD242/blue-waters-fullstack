import type { Mode } from "../modes.ts";
import { appActions, useAppState } from "../appState.ts";

// leaving military mode wipes its website session and memory store (main process)
export function useMode() {
  const { mode } = useAppState();
  return { mode, setMode: (next: Mode) => void appActions.set({ mode: next }) };
}
