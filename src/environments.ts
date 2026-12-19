export type EnvironmentId = "blue-waters" | "white-highlands";

export interface Environment {
  id: EnvironmentId;
  name: string;
  description: string;
  privateName: string;
}

export const ENVIRONMENTS: Record<EnvironmentId, Environment> = {
  "white-highlands": {
    id: "white-highlands",
    name: "White Highlands",
    description: "alpine environment",
    privateName: "Highlands",
  },
  "blue-waters": {
    id: "blue-waters",
    name: "Blue Waters",
    description: "coastal environment",
    privateName: "Waters",
  },
};

export function isEnvironmentId(value: unknown): value is EnvironmentId {
  return value === "blue-waters" || value === "white-highlands";
}
