import { appActions, useAppState } from "../appState.ts";

export function useUserName() {
  const state = useAppState();

  function setName(value: string) {
    const trimmed = value.trim();
    if (!trimmed) return;
    appActions.set({ name: trimmed });
  }

  // skipping stores an empty name: the question is answered, greetings just leave the name out
  function skipName() {
    appActions.set({ name: "" });
  }

  // back to the welcome screen (the environment is asked again too)
  function clearName() {
    appActions.set({ name: null, environment: null });
  }

  return { name: state.name, hasName: state.hasName, setName, skipName, clearName };
}
