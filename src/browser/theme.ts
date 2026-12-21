// How the browser looks: an environment (blue waters, white highlands) or a mode (military, offroad).
// The browser itself is the same for all of them.
export interface BrowserTheme {
  id: "blue-waters" | "white-highlands" | "military" | "offroad";
  /** css class that sets --accent etc. and the grey scale (see index.css) */
  className: string;
  name: string;
  /** shown as "Private <privateName>" on private tabs */
  privateName: string;
  /** null = no logo, the name alone in the big Fjord Ranger lettering */
  logo: string | null;
  /** home page logo needs inverting in dark mode (black logos) */
  invertLogoInDark: boolean;
  tagline: string;
  /** always dark, whatever the dark mode setting says */
  forceDark: boolean;
  /** localStorage prefix, so every environment / mode keeps its own history, tabs and bookmarks */
  storagePrefix: string;
}
