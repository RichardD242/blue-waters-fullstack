import type { BrowserTheme } from "../browser/theme.ts";
import type { AppState } from "../electron.d.ts";
import { BLUE_WATERS } from "../environments/bluewaters/theme.ts";
import { WHITE_HIGHLANDS } from "../environments/whitehighlands/theme.ts";
import { MILITARY } from "../modes/military/theme.ts";
import { OFFROAD } from "../modes/offroad/theme.ts";

/** a mode replaces the environment's look completely; without one the environment's design is used */
export function themeFor(state: Pick<AppState, "mode" | "environment">): BrowserTheme {
  if (state.mode === "military") return MILITARY;
  if (state.mode === "offroad") return OFFROAD;
  return state.environment === "white-highlands" ? WHITE_HIGHLANDS : BLUE_WATERS;
}
