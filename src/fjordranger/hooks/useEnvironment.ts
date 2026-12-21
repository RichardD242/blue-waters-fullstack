import { ENVIRONMENTS } from "../environments.ts";
import type { Environment, EnvironmentId } from "../environments.ts";
import { appActions, useAppState } from "../appState.ts";

export interface EnvironmentControls {
  environment: Environment | null;
  choose: (id: EnvironmentId) => void;
  reset: () => void;
}

export function useEnvironment(): EnvironmentControls {
  const { environment } = useAppState();
  return {
    environment: environment ? ENVIRONMENTS[environment] : null,
    choose: (id) => void appActions.set({ environment: id }),
    reset: () => void appActions.set({ environment: null }),
  };
}
