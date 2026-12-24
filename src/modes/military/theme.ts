import type { BrowserTheme } from "../../browser/theme.ts";

// private mode (internally "military"): carbon / steel, always dark, no logo
export const MILITARY: BrowserTheme = {
  id: "military",
  className: "theme-military",
  name: "Private Mode",
  privateName: "Mode",
  logo: null,
  invertLogoInDark: false,
  tagline: "",
  forceDark: true,
  storagePrefix: "military:", // only settings; military mode never stores browsing data
};
