import type { BrowserTheme } from "../../browser/theme.ts";

// offroad mode: technical / alpine, always dark, no logo
export const OFFROAD: BrowserTheme = {
  id: "offroad",
  className: "theme-offroad",
  name: "Offroad Mode",
  privateName: "Offroad",
  logo: null,
  invertLogoInDark: false,
  tagline: "ready for the field",
  forceDark: true,
  storagePrefix: "offroad:",
};
