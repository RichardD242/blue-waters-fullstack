import { useState } from "react";
import LockScreen from "./components/LockScreen.tsx";
import IntroScreen from "./components/IntroScreen.tsx";
import NameScreen from "./components/NameScreen.tsx";
import EnvironmentPicker from "./components/EnvironmentPicker.tsx";
import { useLock } from "./hooks/useLock.ts";
import { useUserName } from "./hooks/useUserName.ts";
import { useDarkMode } from "./hooks/useDarkMode.ts";
import { useEnvironment } from "./hooks/useEnvironment.ts";
import { useMode } from "./hooks/useMode.ts";
import Browser from "../browser/Browser.tsx";
import { BLUE_WATERS } from "../environments/bluewaters/theme.ts";
import { WHITE_HIGHLANDS } from "../environments/whitehighlands/theme.ts";
import { MILITARY } from "../modes/military/theme.ts";
import { OFFROAD } from "../modes/offroad/theme.ts";

// Fjord Ranger: lock -> welcome -> name -> pick an environment -> that environment
export default function App() {
  const lock = useLock();
  const { name, hasName, setName, skipName, clearName } = useUserName();
  const dark = useDarkMode();
  const env = useEnvironment();
  const { mode, setMode } = useMode();
  const [begun, setBegun] = useState(false);

  if (lock.hasPasscode && !lock.unlocked) {
    return <LockScreen onUnlock={lock.unlock} />;
  }

  if (!hasName) {
    return begun ? <NameScreen onSubmit={setName} onSkip={skipName} /> : <IntroScreen onBegin={() => setBegun(true)} />;
  }

  if (!env.environment) {
    return <EnvironmentPicker name={name as string} onChoose={env.choose} />;
  }

  // a mode replaces the environment's look completely; without one the environment's design is used
  const theme =
    mode === "military" ? MILITARY : mode === "offroad" ? OFFROAD : env.environment.id === "white-highlands" ? WHITE_HIGHLANDS : BLUE_WATERS;

  return (
    <Browser
      // a new mode or environment starts a fresh browser (military mode never sees normal tabs)
      key={`${theme.id}-${mode}`}
      theme={theme}
      mode={mode}
      onChangeMode={setMode}
      lock={lock}
      name={name as string}
      dark={dark}
      onChangeEnvironment={env.reset}
      onClearName={() => {
        env.reset();
        clearName();
      }}
    />
  );
}
