import { useEffect, useState } from "react";
import type { ChromeProfile } from "../../electron.d.ts";
import type { EnvironmentId } from "../environments.ts";
import { ENVIRONMENTS } from "../environments.ts";

interface ChromeImportProps {
  defaultEnvironment: EnvironmentId;
  /** called after a finished import (true) or when there's nothing to import (false) */
  onDone?: (imported: boolean) => void;
  compact?: boolean;
}

const ENV_ORDER: EnvironmentId[] = ["blue-waters", "white-highlands"];

// bookmarks and history from google chrome, read-only. nothing else is ever read.
// history keeps the most recent pages only (the same limit as fjord ranger's own history)
const HISTORY_LIMIT = 5000;
export default function ChromeImport({ defaultEnvironment, onDone, compact = false }: ChromeImportProps) {
  const bridge = window.electron?.chrome;
  const [profiles, setProfiles] = useState<ChromeProfile[] | null>(null);
  const [profile, setProfile] = useState("");
  const [environment, setEnvironment] = useState<EnvironmentId>(defaultEnvironment);
  const [bookmarks, setBookmarks] = useState(true);
  const [history, setHistory] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");

  useEffect(() => {
    if (!bridge) {
      setProfiles([]);
      return;
    }
    bridge.profiles().then((list) => {
      setProfiles(list);
      if (list[0]) setProfile(list[0].id);
      if (list.length === 0) onDone?.(false);
    });
  }, [bridge]);

  if (profiles === null) return null;
  if (profiles.length === 0) return <p className="text-sm text-slate-400 dark:text-slate-500">chrome wasn't found on this computer</p>;

  async function start() {
    if (!bridge) return;
    setBusy(true);
    setResult("");
    const r = await bridge.importData({ profile, environment, bookmarks, history });
    setBusy(false);
    if (!r.ok) {
      setResult(r.error);
      return;
    }
    // only what really happened: counts of new items, failures named separately
    const parts = [];
    if (typeof r.bookmarks === "number") parts.push(r.bookmarks === 1 ? "1 new bookmark" : `${r.bookmarks} new bookmarks`);
    if (typeof r.history === "number") parts.push(r.history === 1 ? "1 new page in your history" : `${r.history} new pages in your history`);
    const summary = parts.length ? `${ENVIRONMENTS[environment].name}: ${parts.join(" and ")}` : "";
    setResult([summary, ...r.errors].filter(Boolean).join(". "));
    onDone?.(true);
  }

  const selected = profiles.find((p) => p.id === profile);
  const pill = (active: boolean) =>
    active
      ? "rounded-full bg-(--accent) px-3 py-1.5 text-xs font-medium text-(--accent-contrast)"
      : "rounded-full px-3 py-1.5 text-xs text-slate-500 transition-colors duration-150 hover:text-(--accent) dark:text-slate-400";
  const check = "accent-(--accent) h-4 w-4";

  return (
    <div className={`flex flex-col gap-4 ${compact ? "items-end" : "items-center"}`}>
      {profiles.length > 1 && (
        <label className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          profile
          <select
            value={profile}
            onChange={(e) => setProfile(e.target.value)}
            className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.browser})
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
        into
        <div className="flex gap-1 rounded-full bg-slate-100 p-1 dark:bg-slate-800">
          {ENV_ORDER.map((id) => (
            <button key={id} type="button" onClick={() => setEnvironment(id)} aria-pressed={environment === id} className={pill(environment === id)}>
              {ENVIRONMENTS[id].name}
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-5 text-sm text-slate-600 dark:text-slate-300">
        <label className="flex items-center gap-2">
          <input type="checkbox" className={check} checked={bookmarks} disabled={!selected?.hasBookmarks} onChange={(e) => setBookmarks(e.target.checked)} />
          bookmarks
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" className={check} checked={history} disabled={!selected?.hasHistory} onChange={(e) => setHistory(e.target.checked)} />
          history
        </label>
      </div>
      <button
        type="button"
        onClick={start}
        disabled={busy || (!bookmarks && !history)}
        className="rounded-full bg-(--accent) px-6 py-2.5 text-sm font-medium text-(--accent-contrast) transition-colors duration-150 hover:bg-(--accent-hover) disabled:opacity-40"
      >
        {busy ? "importing" : "import"}
      </button>
      {result && <p className="max-w-md text-sm text-slate-500 dark:text-slate-400">{result}</p>}
      <p className={`max-w-md text-xs text-slate-400 dark:text-slate-500 ${compact ? "text-right" : "text-center"}`}>
        only bookmarks and history are read, chrome itself isn't changed. history brings the {HISTORY_LIMIT.toLocaleString()} most recent pages. passwords, cookies and
        payment details are never imported.
      </p>
    </div>
  );
}
