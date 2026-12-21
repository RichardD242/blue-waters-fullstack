import { useEffect, useState } from "react";
import LockScreen from "./components/LockScreen.tsx";
import IntroScreen from "./components/IntroScreen.tsx";
import NameScreen from "./components/NameScreen.tsx";
import EnvironmentPicker from "./components/EnvironmentPicker.tsx";
import { useLock } from "./hooks/useLock.ts";
import { useUserName } from "./hooks/useUserName.ts";
import { useEnvironment } from "./hooks/useEnvironment.ts";
import { useMode } from "./hooks/useMode.ts";
import { themeFor } from "./themes.ts";
import Browser from "../browser/Browser.tsx";

// The main window: lock -> welcome -> name -> pick an environment -> the browser (tab bar + toolbar).
// While any full-window screen shows, the main process removes every page from the window.
export default function App() {
  const lock = useLock();
  const { name, hasName, setName, skipName } = useUserName();
  const env = useEnvironment();
  const { mode } = useMode();
  const [begun, setBegun] = useState(false);

  const screen =
    lock.hasPasscode && !lock.unlocked ? "lock" : !hasName ? (begun ? "name" : "intro") : !env.environment ? "picker" : "browser";

  useEffect(() => {
    window.electron?.ui?.setScreen(screen === "browser" ? "browser" : "fullscreen");
  }, [screen]);

  if (screen === "lock") return <LockScreen onUnlock={lock.unlock} />;
  if (screen === "intro") return <IntroScreen onBegin={() => setBegun(true)} />;
  if (screen === "name") return <NameScreen onSubmit={setName} onSkip={skipName} />;
  if (screen === "picker") return <EnvironmentPicker name={name ?? ""} onChoose={env.choose} />;

  const theme = themeFor({ mode, environment: env.environment?.id ?? null });
  return <Browser key={`${theme.id}-${mode}`} theme={theme} mode={mode} />;
}
