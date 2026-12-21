import HomeView from "../browser/views/HomeView.tsx";
import { useSearchHistory } from "../browser/hooks/useSearchHistory.ts";
import { searchAddress } from "../browser/utils/fjordUrl.ts";
import { useAppState } from "../fjordranger/appState.ts";
import { useLock } from "../fjordranger/hooks/useLock.ts";
import { useDarkMode } from "../fjordranger/hooks/useDarkMode.ts";
import { useMode } from "../fjordranger/hooks/useMode.ts";
import { useEnvironment } from "../fjordranger/hooks/useEnvironment.ts";
import { useUserName } from "../fjordranger/hooks/useUserName.ts";
import { go, usePageInfo, usePageTheme, useTitle } from "./usePage.ts";

// fjord://home (and fjord://settings, which opens the settings window right away)
export default function HomePage({ settings = false }: { settings?: boolean }) {
  const state = useAppState();
  const theme = usePageTheme();
  const lock = useLock();
  const { dark, toggle } = useDarkMode();
  const { mode, setMode } = useMode();
  const env = useEnvironment();
  const { clearName } = useUserName();
  const { history, addEntry } = useSearchHistory();
  const info = usePageInfo();
  useTitle(settings ? "settings" : "new tab");

  return (
    <HomeView
      theme={theme}
      mode={mode}
      onChangeMode={setMode}
      dark={dark}
      onToggleDark={toggle}
      history={history}
      onSearch={(query) => {
        addEntry(query);
        go(searchAddress(query));
      }}
      onVisit={go}
      lock={lock}
      isPrivate={info.private}
      name={state.name ?? ""}
      onChangeEnvironment={env.reset}
      onClearName={clearName}
      settingsOpen={settings}
    />
  );
}
