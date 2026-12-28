// the controls fjord ranger's own pages share
export const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent)";
export const primary = `flex items-center gap-2 rounded-full bg-(--accent) px-5 py-2 text-sm font-medium text-(--accent-contrast) transition-colors duration-150 hover:bg-(--accent-hover) disabled:cursor-not-allowed disabled:opacity-40 ${ring}`;
export const secondary = `flex items-center gap-2 rounded-full border border-slate-200 px-4 py-2 text-sm text-slate-600 transition-colors duration-150 hover:border-(--accent) hover:text-(--accent) disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 ${ring}`;
export const field =
  "rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 outline-none focus:border-(--accent) dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";
export const textButton = `rounded text-sm text-(--accent) hover:underline disabled:opacity-50 disabled:no-underline ${ring}`;
export const muted = "text-slate-500 dark:text-slate-400";
export const warn = "text-amber-700 dark:text-amber-400";

export const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};
