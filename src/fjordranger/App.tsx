import { useState } from "react";
import LockScreen from "./components/LockScreen.tsx";
import IntroScreen from "./components/IntroScreen.tsx";
import NameScreen from "./components/NameScreen.tsx";
import EnvironmentPicker from "./components/EnvironmentPicker.tsx";
import { useLock } from "./hooks/useLock.ts";
import { useUserName } from "./hooks/useUserName.ts";
import { useDarkMode } from "./hooks/useDarkMode.ts";
import { useEnvironment } from "./hooks/useEnvironment.ts";
import BlueWaters from "../environments/bluewaters/BlueWaters.tsx";
import WhiteHighlands from "../environments/whitehighlands/WhiteHighlands.tsx";

// Fjord Ranger: lock -> welcome -> name -> pick an environment -> that environment
export default function App() {
  const lock = useLock();
  const { name, hasName, setName, skipName, clearName } = useUserName();
  const dark = useDarkMode();
  const env = useEnvironment();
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

  if (env.environment.id === "white-highlands") {
    return <WhiteHighlands onChangeEnvironment={env.reset} />;
  }

  return (
    <BlueWaters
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
