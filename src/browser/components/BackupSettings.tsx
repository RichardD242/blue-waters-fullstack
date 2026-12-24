import { useState } from "react";
import type { ReactNode } from "react";
import type { BackupSummary } from "../../electron.d.ts";

interface BackupSettingsProps {
  Row: (props: { label: string; description?: string; children: ReactNode }) => ReactNode;
  buttonSecondary: string;
  buttonDanger: string;
}

function size(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function describe(s: BackupSummary) {
  const parts = [
    s.bookmarks ? `${s.bookmarks} bookmarks` : "",
    s.visits ? `${s.visits} history entries` : "",
    s.resources ? `${s.resources} offline resources` : "",
    s.packs ? `${s.packs} trip packs` : "",
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : "settings only";
}

// settings: a backup file of everything on this computer, and restoring one (with a clear confirm step)
export default function BackupSettings({ Row, buttonSecondary, buttonDanger }: BackupSettingsProps) {
  const bridge = window.electron?.backup;
  const [busy, setBusy] = useState<"" | "saving" | "checking" | "restoring">("");
  const [message, setMessage] = useState("");
  const [chosen, setChosen] = useState<{ token: string; file: string; createdAt: string; summary: BackupSummary } | null>(null);

  if (!bridge) return null;

  async function save() {
    setBusy("saving");
    setMessage("");
    const result = await bridge!.create();
    setBusy("");
    if (!result) return;
    setMessage(result.ok ? `backup saved, ${size(result.size)}: ${describe(result.summary)}` : result.error);
  }

  async function choose() {
    setBusy("checking");
    setMessage("");
    const result = await bridge!.choose();
    setBusy("");
    if (!result) return;
    if (!result.ok) setMessage(result.error);
    else setChosen(result);
  }

  async function restore() {
    if (!chosen) return;
    setBusy("restoring");
    const result = await bridge!.restore(chosen.token);
    if (result.ok) {
      setMessage("restored. fjord ranger starts again in a moment");
      return;
    }
    setBusy("");
    setChosen(null);
    setMessage(result.error);
  }

  return (
    <>
      <Row label="Back up" description="bookmarks, history, tabs, favorites, offline library, trip packs and settings. no cookies, passwords or private tabs">
        <button type="button" onClick={save} disabled={busy !== ""} className={buttonSecondary}>
          {busy === "saving" ? "saving" : "save a backup"}
        </button>
      </Row>
      <Row label="Restore">
        {!chosen && (
          <button type="button" onClick={choose} disabled={busy !== ""} className={buttonSecondary}>
            {busy === "checking" ? "checking" : "choose a backup"}
          </button>
        )}
      </Row>
      {chosen && (
        <div className="space-y-3 rounded-2xl border border-slate-200 p-4 text-sm dark:border-slate-700">
          <p className="text-slate-600 dark:text-slate-300">
            {chosen.file}, made {new Date(chosen.createdAt).toLocaleString()}: {describe(chosen.summary)}.
          </p>
          <p className="text-slate-500 dark:text-slate-400">
            this replaces the bookmarks, history, tabs, offline library, trip packs and settings on this computer. what's here now is kept in a safety
            copy, and your passcode stays. fjord ranger starts again afterwards.
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setChosen(null)} disabled={busy === "restoring"} className={buttonSecondary}>
              cancel
            </button>
            <button type="button" onClick={restore} disabled={busy === "restoring"} className={buttonDanger}>
              {busy === "restoring" ? "restoring" : "replace and restore"}
            </button>
          </div>
        </div>
      )}
      {message && <p className="text-right text-sm text-slate-500 dark:text-slate-400">{message}</p>}
    </>
  );
}
