export type Mode = "normal" | "military" | "offroad";

export interface ModeInfo {
  label: string;
  description: string;
}

export const MODES: Record<Mode, ModeInfo> = {
  normal: { label: "Standard", description: "Regular browser" },
  // internal id stays "military" so existing settings keep working
  military: { label: "Private", description: "Nothing kept on this computer after you leave" },
  offroad: { label: "Offroad", description: "Offline work and saved pages" },
};

export function isMode(value: unknown): value is Mode {
  return value === "normal" || value === "military" || value === "offroad";
}
