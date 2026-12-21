export type Mode = "normal" | "military" | "offroad";

export interface ModeInfo {
  label: string;
  description: string;
}

export const MODES: Record<Mode, ModeInfo> = {
  normal: { label: "Standard", description: "Regular browser" },
  military: { label: "Military", description: "Maximum privacy" },
  offroad: { label: "Offroad", description: "Offline work and saved pages" },
};

export function isMode(value: unknown): value is Mode {
  return value === "normal" || value === "military" || value === "offroad";
}
