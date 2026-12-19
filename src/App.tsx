import { useState } from "react";
import BrowserShell from "./pages/BrowserShell.tsx";
import LockScreen from "./components/LockScreen.tsx";
import IntroScreen from "./components/IntroScreen.tsx";
import WelcomeModal from "./components/WelcomeModal.tsx";
import EnvironmentPicker from "./components/EnvironmentPicker.tsx";
import { useLock } from "./hooks/useLock.ts";
import { useUserName } from "./hooks/useUserName.ts";
import { useDarkMode } from "./hooks/useDarkMode.ts";
import { useEnvironment } from "./hooks/useEnvironment.ts";

export default function App() {
  const lock = useLock();
  const { name, hasName, setName, clearName } = useUserName();
  const dark = useDarkMode();
  const env = useEnvironment();
  const [begun, setBegun] = useState(false);

  if (lock.hasPasscode && !lock.unlocked) {
    return <LockScreen onUnlock={lock.unlock} />;
  }

  if (!hasName) {
    return begun ? <WelcomeModal onSubmit={setName} /> : <IntroScreen onBegin={() => setBegun(true)} />;
  }

  if (!env.environment) {
    return <EnvironmentPicker name={name as string} onChoose={env.choose} />;
  }

  return (
    <BrowserShell
      lock={lock}
      name={name as string}
      dark={dark}
      environment={env.environment}
      onChangeEnvironment={env.reset}
      onClearName={() => {
        env.reset();
        clearName();
      }}
    />
  );
}
