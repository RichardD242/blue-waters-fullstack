import HomeView from "../browser/views/HomeView.tsx";
import { useAppState } from "../fjordranger/appState.ts";
import { useLock } from "../fjordranger/hooks/useLock.ts";
import { useDarkMode } from "../fjordranger/hooks/useDarkMode.ts";
import { useMode } from "../fjordranger/hooks/useMode.ts";
import { useEnvironment } from "../fjordranger/hooks/useEnvironment.ts";
import { useUserName } from "../fjordranger/hooks/useUserName.ts";
import { usePageInfo, usePageTheme, useTitle } from "./usePage.ts";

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
    />
  );
}
