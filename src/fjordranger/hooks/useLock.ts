import { appActions, useAppState } from "../appState.ts";

export interface LockControls {
  hasPasscode: boolean;
  unlocked: boolean;
  setPasscode: (pin: string) => Promise<void>;
  removePasscode: () => void;
  unlock: (pin: string) => Promise<boolean>;
  lock: () => void;
}

// the passcode hash, the 30-minute timer and hiding the pages all live in the main process
export function useLock(): LockControls {
  const state = useAppState();
  return {
    hasPasscode: state.hasPasscode,
    unlocked: !state.locked,
    setPasscode: async (pin) => {
      await appActions.setPasscode(pin);
    },
    removePasscode: () => void appActions.removePasscode(),
    unlock: appActions.unlock,
    lock: () => void appActions.lock(),
  };
}
