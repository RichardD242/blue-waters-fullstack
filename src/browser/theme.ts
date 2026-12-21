// What makes an environment look like itself. The browser is the same for all of them.
export interface BrowserTheme {
  id: "blue-waters" | "white-highlands";
  /** css class that sets --accent etc. (see index.css) */
  className: string;
  name: string;
  /** shown as "Private <privateName>" on private tabs */
  privateName: string;
  logo: string;
  /** home page logo needs inverting in dark mode (black logos) */
  invertLogoInDark: boolean;
  tagline: string;
  /** localStorage prefix, so every environment keeps its own history, tabs and bookmarks */
  storagePrefix: string;
}
