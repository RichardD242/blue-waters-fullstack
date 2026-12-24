import SearchBar from "../components/SearchBar.tsx";
import SettingsPanel from "../components/SettingsPanel.tsx";
import Favorites from "../components/Favorites.tsx";
import type { BrowserTheme } from "../theme.ts";
import type { LockControls } from "../../fjordranger/hooks/useLock.ts";
import type { Mode } from "../../fjordranger/modes.ts";
import { greeting } from "../../fjordranger/utils/greeting.ts";

interface HomeViewProps {
  theme: BrowserTheme;
  mode: Mode;
  onChangeMode: (mode: Mode) => void;
  dark: boolean;
  onToggleDark: () => void;
  lock: LockControls;
  isPrivate: boolean;
  name: string;
  onChangeEnvironment: () => void;
  onClearName: () => void;
  /** fjord://settings opens the settings window right away */
  settingsOpen?: boolean;
  /** shown under the search field (offroad mode: the trip packs) */
  below?: React.ReactNode;
}

export default function HomeView({
  theme,
  mode,
  onChangeMode,
  dark,
  onToggleDark,
  lock,
  isPrivate,
  name,
  onChangeEnvironment,
  onClearName,
  settingsOpen = false,
  below,
}: HomeViewProps) {
  function focusSearch() {
    document.getElementById("search-input")?.focus();
  }

  return (
    // spacing and logo follow the window height too: unchanged on normal screens, nothing overflows on small ones
    <main
      className="relative flex flex-1 flex-col items-center justify-center bg-white px-4 dark:bg-slate-900"
      style={{ ["--home-gap" as string]: "clamp(1rem, 6.8vh, 3.5rem)", gap: "var(--home-gap)" }}
    >
      <nav className="absolute left-4 top-4 flex items-center gap-6 text-sm text-slate-500 dark:text-slate-400">
        <button type="button" onClick={focusSearch} className="transition-colors duration-150 hover:text-(--accent)">
          search
        </button>
      </nav>
      <SettingsPanel
        defaultOpen={settingsOpen}
        dark={dark}
        forcedDark={theme.forceDark}
        onToggleDark={onToggleDark}
        lock={lock}
        mode={mode}
        onChangeMode={onChangeMode}
        onChangeEnvironment={onChangeEnvironment}
        onClearName={onClearName}
      />
      <div className="flex flex-col items-center gap-5">
        {!isPrivate && theme.logo && (
          <p className="text-lg text-slate-400 dark:text-slate-500">
            {greeting().toLowerCase()}
            {name ? `, ${name}` : ""}
          </p>
        )}
        {theme.logo ? (
          // full size (11rem logo, 8rem wordmark) on big screens, smaller together on small laptops
          <div className="flex items-center" style={{ gap: "clamp(0.75rem, 1.6vw, 1.25rem)" }}>
            <img
              src={theme.logo}
              alt=""
              className={`aspect-square shrink-0 ${theme.invertLogoInDark ? "dark:invert" : ""}`}
              style={{ width: "clamp(4rem, min(13vw, 21.5vh), 11rem)" }}
            />
            <span className="whitespace-nowrap font-serif leading-none text-(--accent)" style={{ fontSize: "clamp(2.75rem, min(9.4vw, 15.6vh), 8rem)" }}>
              {isPrivate ? (
                <>
                  <span className="underline">Private</span> {theme.privateName}
                </>
              ) : (
                theme.name
              )}
            </span>
          </div>
        ) : (
          // modes: no logo, just the name in the big Fjord Ranger lettering
          <h1 className="display-title whitespace-nowrap text-center text-slate-100" style={{ fontSize: "min(200px, 13vw, 24vh)" }}>
            {isPrivate ? `Private ${theme.privateName}` : theme.name}
          </h1>
        )}
      </div>
      {theme.tagline && (
        <p className="text-lg text-slate-400 dark:text-slate-500" style={{ marginTop: "calc(1rem - var(--home-gap))" }}>
          {theme.tagline}
        </p>
      )}
      <SearchBar placeholder={mode === "offroad" ? "search saved pages and the web" : "search something"} />
      {below}
      {mode !== "military" && <Favorites />}
    </main>
  );
}
