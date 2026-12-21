import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Settings, X } from "lucide-react";
import type { LockControls } from "../../fjordranger/hooks/useLock.ts";
import { SEARCH_ENGINES } from "../utils/url.ts";
import type { SearchEngine } from "../utils/url.ts";
import { MODES } from "../../fjordranger/modes.ts";
import type { Mode } from "../../fjordranger/modes.ts";

interface SettingsPanelProps {
  dark: boolean;
  /** the current mode always uses its own dark palette */
  forcedDark: boolean;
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
const STORAGE_PREFIXES = ["bluewaters:", "whitehighlands:", "fjordranger:", "military:", "offroad:"];

const buttonBase =
  "rounded-full px-4 py-2 text-sm font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40";
const buttonSecondary = `${buttonBase} border border-slate-200 text-slate-600 hover:border-(--accent) hover:text-(--accent) dark:border-slate-700 dark:text-slate-300`;
const buttonPrimary = `${buttonBase} bg-(--accent) text-(--accent-contrast) hover:bg-(--accent-hover)`;
const buttonDanger = `${buttonBase} bg-red-600 text-white hover:bg-red-700`;
const inputClass =
  "w-36 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 outline-none focus:border-(--accent) dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="py-6 first:pt-0">
      <h3 className="mb-4 text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
      <div className="space-y-5">{children}</div>
    </section>
  );
}

function Row({ label, description, children }: { label: string; description?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{label}</p>
        {description && <p className="mt-0.5 text-sm text-slate-400 dark:text-slate-500">{description}</p>}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

export default function SettingsPanel({
  dark,
  forcedDark,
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
  const [confirming, setConfirming] = useState<"remove-passcode" | "clear-data" | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function close() {
    setOpen(false);
    setEditing(false);
    setConfirming(null);
    setError("");
  }

  async function handleSetPasscode(event: FormEvent) {
    event.preventDefault();
    if (pin.length < 4) {
      setError("at least 4 digits");
      return;
    }
    if (pin !== confirm) {
      setError("the passcodes don't match");
      return;
    }
    await lock.setPasscode(pin);
    setPin("");
    setConfirm("");
    setError("");
    setEditing(false);
  }

  async function handleClearAllData() {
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
        onClick={() => setOpen(true)}
        aria-label="settings"
        className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition-colors duration-150 hover:border-(--accent) hover:text-(--accent) dark:border-slate-700 dark:text-slate-400"
      >
        <Settings size={18} />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-6 backdrop-blur-sm"
          onMouseDown={(event) => event.target === event.currentTarget && close()}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="settings"
            className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <header className="flex items-center justify-between border-b border-slate-100 px-8 py-5 dark:border-slate-800">
              <div>
                <h2 className="display-title text-4xl text-slate-900 dark:text-slate-100">Settings</h2>
              </div>
              <button
                type="button"
                onClick={close}
                aria-label="close settings"
                className="flex h-10 w-10 items-center justify-center rounded-full text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X size={20} />
              </button>
            </header>

            <div className="divide-y divide-slate-100 overflow-y-auto px-8 py-6 dark:divide-slate-800">
              <Section title="Appearance">
                <Row label="Dark mode">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={dark || forcedDark}
                    disabled={forcedDark}
                    onClick={onToggleDark}
                    className={`flex h-6 w-11 items-center rounded-full px-0.5 transition-colors duration-150 disabled:opacity-50 ${
                      dark || forcedDark ? "bg-(--accent)" : "bg-slate-200 dark:bg-slate-700"
                    }`}
                  >
                    <span
                      className={`h-5 w-5 rounded-full bg-white shadow transition-transform duration-150 ${
                        dark || forcedDark ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </Row>
              </Section>

              <Section title="Search">
                <Row label="Open full results on">
                  <div className="flex gap-1 rounded-full bg-slate-100 p-1 dark:bg-slate-800">
                    {ENGINE_ORDER.map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onChangeEngine(id)}
                        aria-pressed={engine === id}
                        className={
                          engine === id
                            ? "rounded-full bg-(--accent) px-3 py-1.5 text-xs font-medium text-(--accent-contrast)"
                            : "rounded-full px-3 py-1.5 text-xs text-slate-500 transition-colors duration-150 hover:text-(--accent) dark:text-slate-400"
                        }
                      >
                        {SEARCH_ENGINES[id].label}
                      </button>
                    ))}
                  </div>
                </Row>
              </Section>

              <Section title="Security">
                <Row label="Passcode lock">
                  {lock.hasPasscode ? (
                    confirming === "remove-passcode" ? (
                      <>
                        <span className="text-sm text-slate-500 dark:text-slate-400">remove it?</span>
                        <button type="button" onClick={() => setConfirming(null)} className={buttonSecondary}>
                          keep
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            lock.removePasscode();
                            setConfirming(null);
                          }}
                          className={buttonDanger}
                        >
                          remove
                        </button>
                      </>
                    ) : (
                      <>
                        <button type="button" onClick={lock.lock} className={buttonSecondary}>
                          lock now
                        </button>
                        <button type="button" onClick={() => setConfirming("remove-passcode")} className={buttonSecondary}>
                          remove
                        </button>
                      </>
                    )
                  ) : (
                    !editing && (
                      <button type="button" onClick={() => setEditing(true)} className={buttonPrimary}>
                        set passcode
                      </button>
                    )
                  )}
                </Row>
                {editing && !lock.hasPasscode && (
                  <form onSubmit={handleSetPasscode} className="flex flex-wrap items-center justify-end gap-2">
                    <input
                      type="password"
                      inputMode="numeric"
                      autoFocus
                      value={pin}
                      onChange={(event) => setPin(event.target.value)}
                      placeholder="new passcode"
                      className={inputClass}
                    />
                    <input
                      type="password"
                      inputMode="numeric"
                      value={confirm}
                      onChange={(event) => setConfirm(event.target.value)}
                      placeholder="repeat"
                      className={inputClass}
                    />
                    <button type="button" onClick={() => setEditing(false)} className={buttonSecondary}>
                      cancel
                    </button>
                    <button type="submit" className={buttonPrimary}>
                      save
                    </button>
                    {error && <p className="w-full text-right text-sm text-red-500">{error}</p>}
                  </form>
                )}
              </Section>

              <Section title="Profile">
                <Row label="Environment">
                  <button type="button" onClick={onChangeEnvironment} className={buttonSecondary}>
                    change environment
                  </button>
                </Row>
                <Row label="Your name">
                  <button type="button" onClick={onClearName} className={buttonSecondary}>
                    forget my name
                  </button>
                </Row>
              </Section>

              <Section title="Data">
                <Row label="Clear all data">
                  {confirming === "clear-data" ? (
                    <>
                      <span className="text-sm text-slate-500 dark:text-slate-400">this can't be undone</span>
                      <button type="button" onClick={() => setConfirming(null)} className={buttonSecondary}>
                        cancel
                      </button>
                      <button type="button" onClick={handleClearAllData} className={buttonDanger}>
                        delete everything
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirming("clear-data")}
                      className={`${buttonBase} border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/40`}
                    >
                      clear all data
                    </button>
                  )}
                </Row>
              </Section>
              <Section title="Mode">
                <div className="grid gap-3 sm:grid-cols-3">
                  {MODE_ORDER.map((id) => {
                    const info = MODES[id];
                    const active = mode === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onChangeMode(id)}
                        aria-pressed={active}
                        className={
                          active
                            ? "flex flex-col rounded-2xl border-2 border-(--accent) bg-slate-50 px-4 py-3 text-left dark:bg-slate-800"
                            : "flex flex-col rounded-2xl border-2 border-slate-200 px-4 py-3 text-left transition-colors duration-150 hover:border-slate-400 dark:border-slate-700 dark:hover:border-slate-500"
                        }
                      >
                        <span className="text-base font-semibold text-slate-900 dark:text-slate-100">{info.label}</span>
                        <span className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{info.description}</span>
                      </button>
                    );
                  })}
                </div>
              </Section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
