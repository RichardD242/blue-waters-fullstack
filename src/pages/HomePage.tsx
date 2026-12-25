import HomeView from "../browser/views/HomeView.tsx";
import { useAppState } from "../fjordranger/appState.ts";
import { useLock } from "../fjordranger/hooks/useLock.ts";
import { useDarkMode } from "../fjordranger/hooks/useDarkMode.ts";
import { useMode } from "../fjordranger/hooks/useMode.ts";
import { useEnvironment } from "../fjordranger/hooks/useEnvironment.ts";
import { useUserName } from "../fjordranger/hooks/useUserName.ts";
import { go, usePageInfo, usePageTheme, useTitle } from "./usePage.ts";
import { readinessText, usePacks } from "./usePacks.ts";

// fjord://home (and fjord://settings, which opens the settings window right away)
export default function HomePage({ settings = false }: { settings?: boolean }) {
  const state = useAppState();
  const theme = usePageTheme();
  const lock = useLock();
  const { dark, toggle } = useDarkMode();
  const { mode, setMode } = useMode();
  const env = useEnvironment();
  const { clearName } = useUserName();
  const info = usePageInfo();
  useTitle(settings ? "settings" : "new tab");
  const packs = usePacks();

  // offroad: open a trip pack right from the home page
  const below =
    mode === "offroad" ? (
      <div className="flex w-full max-w-3xl flex-col items-center gap-2" style={{ marginTop: "calc(2rem - var(--home-gap, 3.5rem))" }}>
        {packs && packs.length > 0 ? (
          <ul className="flex w-full flex-wrap justify-center gap-x-6 gap-y-1">
            {packs.slice(0, 4).map((pack) => (
              <li key={pack.id}>
                <button type="button" onClick={() => go(`fjord://packs/${pack.id}`)} className="text-sm text-slate-500 transition-colors duration-150 hover:text-(--accent) dark:text-slate-400">
                  {pack.name} <span className="text-slate-400 dark:text-slate-500">{readinessText(pack)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex items-center gap-6">
          <button type="button" onClick={() => go("fjord://maps")} className="text-sm text-(--accent) hover:underline">
            maps
          </button>
          <button type="button" onClick={() => go("fjord://packs")} className="text-sm text-(--accent) hover:underline">
            {packs && packs.length > 0 ? "all trip packs" : "make a trip pack"}
          </button>
        </div>
      </div>
    ) : undefined;

  return (
    <HomeView
      theme={theme}
      mode={mode}
      onChangeMode={setMode}
      dark={dark}
      onToggleDark={toggle}
      lock={lock}
      isPrivate={info.private}
      name={state.name ?? ""}
      onChangeEnvironment={env.reset}
      onClearName={clearName}
      settingsOpen={settings}
      below={below}
    />
  );
}
