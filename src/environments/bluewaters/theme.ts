import type { BrowserTheme } from "../../browser/theme.ts";

// coastal environment
export const BLUE_WATERS: BrowserTheme = {
  id: "blue-waters",
  className: "theme-bluewaters",
  name: "Blue Waters",
  privateName: "Waters",
  logo: "./bluewaters/logo.png",
  invertLogoInDark: false,
  tagline: "the best low cortisol search engine",
  forceDark: false,
  storagePrefix: "bluewaters:", // unchanged, so existing history/tabs/bookmarks stay
};
