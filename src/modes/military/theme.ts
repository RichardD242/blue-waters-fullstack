import type { BrowserTheme } from "../../browser/theme.ts";

// military mode: carbon / steel, always dark, no logo
export const MILITARY: BrowserTheme = {
  id: "military",
  className: "theme-military",
  name: "Military Mode",
  privateName: "Military",
  logo: null,
  invertLogoInDark: false,
  tagline: "",
  forceDark: true,
  storagePrefix: "military:", // only settings; military mode never stores browsing data
};
