import { useState } from "react";
import { ENVIRONMENTS, isEnvironmentId } from "../environments.ts";
import type { Environment, EnvironmentId } from "../environments.ts";

const STORAGE_KEY = "fjordranger:environment";

function readEnvironment(): EnvironmentId | null {
  const raw = localStorage.getItem(STORAGE_KEY);
  return isEnvironmentId(raw) ? raw : null;
}

export interface EnvironmentControls {
  environment: Environment | null;
  choose: (id: EnvironmentId) => void;
  reset: () => void;
}

export function useEnvironment(): EnvironmentControls {
  const [id, setId] = useState<EnvironmentId | null>(() => readEnvironment());

  function choose(next: EnvironmentId) {
    localStorage.setItem(STORAGE_KEY, next);
    setId(next);
  }

  function reset() {
    localStorage.removeItem(STORAGE_KEY);
    setId(null);
  }

  return { environment: id ? ENVIRONMENTS[id] : null, choose, reset };
}
