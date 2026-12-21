import { appActions, useAppState } from "../appState.ts";

export interface DarkModeControls {
  dark: boolean;
  toggle: () => void;
}

// the html "dark" class is set by appState for every renderer
export function useDarkMode(): DarkModeControls {
  const { dark } = useAppState();
  return { dark, toggle: () => void appActions.set({ dark: !dark }) };
}
