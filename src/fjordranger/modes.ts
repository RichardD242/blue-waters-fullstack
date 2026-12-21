export type Mode = "normal" | "military" | "offroad";

export const MODES: Record<Mode, { label: string; short: string; description: string; color: string }> = {
  normal: {
    label: "Normal",
    short: "",
    description: "a regular browser, keeps your history, tabs and bookmarks",
    color: "",
  },
  military: {
    label: "Military",
    short: "MM",
    description: "leaves no traces: no history, nothing saved, separate session wiped on exit",
    color: "#166a3e",
  },
  offroad: {
    label: "Offroad",
    short: "OR",
    description: "offline use: save pages to this computer and read them without internet",
    color: "#8c2f0a",
  },
};

export function isMode(value: unknown): value is Mode {
  return value === "normal" || value === "military" || value === "offroad";
}
