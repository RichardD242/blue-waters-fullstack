import { useState } from "react";
import type { FormEvent } from "react";
import { Compass, Lock, LockOpen, Moon, Settings, Sun, Trash2, UserX } from "lucide-react";
import type { LockControls } from "../../fjordranger/hooks/useLock.ts";
import { SEARCH_ENGINES } from "../utils/url.ts";
import type { SearchEngine } from "../utils/url.ts";
import { MODES } from "../../fjordranger/modes.ts";
import type { Mode } from "../../fjordranger/modes.ts";

interface SettingsPanelProps {
  dark: boolean;
  onToggleDark: () => void;
  lock: LockControls;
  mode: Mode;
  onChangeMode: (mode: Mode) => void;
  engine: SearchEngine;
  onChangeEngine: (engine: SearchEngine) => void;
  onChangeEnvironment: () => void;
  onClearName: () => void;
}

const ENGINE_ORDER: SearchEngine[] = ["duckduckgo", "startpage", "ecosia"];
const MODE_ORDER: Mode[] = ["normal", "military", "offroad"];
const STORAGE_PREFIXES = ["bluewaters:", "whitehighlands:", "fjordranger:"];

export default function SettingsPanel({
  dark,
  onToggleDark,
  lock,
  mode,
  onChangeMode,
  engine,
  onChangeEngine,
  onChangeEnvironment,
  onClearName,
}: SettingsPanelProps) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");

  async function handleSetPasscode(event: FormEvent) {
    event.preventDefault();
    if (pin.length < 4) {
      setError("passcode must be at least 4 digits");
      return;
    }
    if (pin !== confirm) {
      setError("passcodes don't match");
      return;
    }
    await lock.setPasscode(pin);
    setPin("");
    setConfirm("");
    setError("");
    setEditing(false);
  }

  function handleRemovePasscode() {
    if (window.confirm("remove your password?")) {
      lock.removePasscode();
    }
  }

  async function handleClearAllData() {
    if (!window.confirm("delete all data? this cannot be undone")) {
      return;
    }
    Object.keys(localStorage)
      .filter((key) => STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix)))
      .forEach((key) => localStorage.removeItem(key));
    // offline pages and the in-memory website sessions too
    const offline = window.electron?.offline;
    if (offline) {
      for (const page of await offline.list()) await offline.remove(page.id);
    }
    await window.electron?.clearSession("military");
    await window.electron?.clearSession("private");
    window.location.reload();
  }

  return (
    <div className="absolute right-4 top-4">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-label="settings"
        className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition-colors duration-150 hover:border-(--accent) hover:text-(--accent) dark:border-slate-700 dark:text-slate-400"
      >
        <Settings size={18} />
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <button
            type="button"
            onClick={onToggleDark}
            className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm text-slate-600 transition-colors duration-150 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <span className="flex items-center gap-2">
              {dark ? <Moon size={16} /> : <Sun size={16} />}
              dark mode
            </span>
            <span
              className={
                dark
                  ? "flex h-5 w-9 shrink-0 items-center rounded-full bg-(--accent) px-0.5 transition-colors duration-150"
                  : "flex h-5 w-9 shrink-0 items-center rounded-full bg-slate-200 px-0.5 transition-colors duration-150 dark:bg-slate-600"
              }
            >
              <span
                className={
                  dark
                    ? "h-4 w-4 translate-x-4 rounded-full bg-white transition-transform duration-150"
                    : "h-4 w-4 translate-x-0 rounded-full bg-white transition-transform duration-150"
                }
              />
            </span>
          </button>

          <div className="px-3 py-2">
            <p className="text-sm text-slate-600 dark:text-slate-300">mode</p>
            <div className="mt-2 flex gap-1 rounded-full bg-slate-100 p-0.5 dark:bg-slate-900">
              {MODE_ORDER.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangeMode(id)}
                  aria-pressed={mode === id}
                  style={mode === id && MODES[id].color ? { backgroundColor: MODES[id].color, color: "#fff" } : undefined}
                  className={
                    mode === id
                      ? "flex-1 rounded-full bg-(--accent) px-2 py-1 text-xs text-(--accent-contrast) transition-colors duration-150"
                      : "flex-1 rounded-full px-2 py-1 text-xs text-slate-500 transition-colors duration-150 hover:text-(--accent) dark:text-slate-400"
                  }
                >
                  {MODES[id].label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs leading-snug text-slate-400 dark:text-slate-500">{MODES[mode].description}</p>
          </div>

          <div className="px-3 py-2">
            <p className="text-sm text-slate-600 dark:text-slate-300">open full search on</p>
            <div className="mt-2 flex gap-1 rounded-full bg-slate-100 p-0.5 dark:bg-slate-900">
              {ENGINE_ORDER.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangeEngine(id)}
                  aria-pressed={engine === id}
                  className={
                    engine === id
                      ? "flex-1 rounded-full bg-(--accent) px-2 py-1 text-xs text-(--accent-contrast) transition-colors duration-150"
                      : "flex-1 rounded-full px-2 py-1 text-xs text-slate-500 transition-colors duration-150 hover:text-(--accent) dark:text-slate-400"
                  }
                >
                  {SEARCH_ENGINES[id].label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={onChangeEnvironment}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-slate-600 transition-colors duration-150 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <Compass size={16} />
            change environment
          </button>

          <button
            type="button"
            onClick={onClearName}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-slate-600 transition-colors duration-150 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <UserX size={16} />
            forget my name
          </button>

          {!lock.hasPasscode && !editing && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-slate-600 transition-colors duration-150 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <Lock size={16} />
              set passcode
            </button>
          )}

          {lock.hasPasscode && (
            <>
              <button
                type="button"
                onClick={lock.lock}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-slate-600 transition-colors duration-150 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <Lock size={16} />
                lock now
              </button>
              <button
                type="button"
                onClick={handleRemovePasscode}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-slate-600 transition-colors duration-150 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <LockOpen size={16} />
                remove passcode
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleClearAllData}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-red-500 transition-colors duration-150 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
          >
            <Trash2 size={16} />
            clear all data
          </button>

          {editing && (
            <form onSubmit={handleSetPasscode} className="flex flex-col gap-2 px-3 py-2">
              <input
                type="password"
                inputMode="numeric"
                autoFocus
                value={pin}
                onChange={(event) => setPin(event.target.value)}
                placeholder="new passcode"
                className="w-full rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-(--accent) dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <input
                type="password"
                inputMode="numeric"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                placeholder="confirm passcode"
                className="w-full rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-(--accent) dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              {error && <p className="text-xs text-red-500">{error}</p>}
              <button
                type="submit"
                className="rounded-full bg-(--accent) px-3 py-1.5 text-sm font-medium text-(--accent-contrast) transition-colors duration-150 hover:bg-(--accent-hover)"
              >
                save
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}