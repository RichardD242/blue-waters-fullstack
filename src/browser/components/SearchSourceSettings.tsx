import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { SearchProvider, SearchSettings } from "../../electron.d.ts";

interface SearchSourceSettingsProps {
  /** same look as the other settings rows */
  Row: (props: { label: string; children: React.ReactNode }) => React.ReactNode;
  buttonPrimary: string;
  buttonSecondary: string;
  inputClass: string;
}

const PROVIDERS: { id: SearchProvider; label: string }[] = [
  { id: "searxng", label: "SearXNG" },
  { id: "brave", label: "Brave" },
  { id: "none", label: "None" },
];

type Note = { ok: boolean; text: string } | null;

// where search results come from: your own SearXNG server, the Brave Search API, or nothing
export default function SearchSourceSettings({ Row, buttonPrimary, buttonSecondary, inputClass }: SearchSourceSettingsProps) {
  const bridge = window.electron?.searchSettings;
  const [settings, setSettings] = useState<SearchSettings | null>(null);
  const [address, setAddress] = useState("");
  const [key, setKey] = useState("");
  const [note, setNote] = useState<Note>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    bridge?.get().then((loaded) => {
      setSettings(loaded);
      setAddress(loaded.searxngUrl);
    });
  }, [bridge]);

  if (!bridge) {
    return (
      <Row label="Results source">
        <span className="text-sm text-slate-400 dark:text-slate-500">available in the desktop app</span>
      </Row>
    );
  }
  if (!settings) return null;

  async function save(patch: Parameters<NonNullable<typeof bridge>["set"]>[0]) {
    const result = await bridge!.set(patch);
    if (result.ok) {
      setSettings(result.settings);
      setAddress(result.settings.searxngUrl);
      return true;
    }
    setNote({ ok: false, text: result.error });
    return false;
  }

  async function test() {
    setBusy(true);
    setNote(null);
    const result = await bridge!.test(settings!.provider);
    setNote({ ok: result.ok, text: result.message });
    setBusy(false);
  }

  async function saveAddress(event?: FormEvent) {
    event?.preventDefault();
    if (address.trim() === settings!.searxngUrl) return;
    setNote(null);
    await save({ searxngUrl: address });
  }

  async function saveKey(event: FormEvent) {
    event.preventDefault();
    setNote(null);
    if (await save({ braveKey: key })) setKey("");
  }

  return (
    <>
      <Row label="Results source">
        <div className="flex gap-1 rounded-full bg-slate-100 p-1 dark:bg-slate-800">
          {PROVIDERS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setNote(null);
                save({ provider: id });
              }}
              aria-pressed={settings.provider === id}
              className={
                settings.provider === id
                  ? "rounded-full bg-(--accent) px-3 py-1.5 text-xs font-medium text-(--accent-contrast)"
                  : "rounded-full px-3 py-1.5 text-xs text-slate-500 transition-colors duration-150 hover:text-(--accent) dark:text-slate-400"
              }
            >
              {label}
            </button>
          ))}
        </div>
      </Row>

      {settings.provider === "searxng" && (
        <Row label="Server address">
          <form onSubmit={saveAddress} className="flex items-center gap-2">
            <input
              type="url"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              onBlur={() => saveAddress()}
              spellCheck={false}
              aria-label="searxng server address"
              className={`${inputClass} w-64`}
            />
            <button type="button" onClick={async () => (await saveAddress(), test())} disabled={busy} className={buttonSecondary}>
              {busy ? "testing" : "test"}
            </button>
          </form>
        </Row>
      )}

      {settings.provider === "brave" && (
        <Row label="API key">
          {settings.hasBraveKey ? (
            <>
              <span className="text-sm text-slate-400 dark:text-slate-500">key saved</span>
              <button type="button" onClick={test} disabled={busy} className={buttonSecondary}>
                {busy ? "testing" : "test"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setNote(null);
                  save({ removeBraveKey: true });
                }}
                className={buttonSecondary}
              >
                remove key
              </button>
            </>
          ) : (
            <form onSubmit={saveKey} className="flex items-center gap-2">
              <input
                type="password"
                value={key}
                onChange={(event) => setKey(event.target.value)}
                placeholder="brave search api key"
                autoComplete="off"
                spellCheck={false}
                aria-label="brave search api key"
                className={`${inputClass} w-64`}
              />
              <button type="submit" disabled={!key.trim()} className={buttonPrimary}>
                save
              </button>
            </form>
          )}
        </Row>
      )}

      {settings.provider === "brave" && settings.keyStorage === "session" && (
        <p className="text-right text-sm text-slate-400 dark:text-slate-500">
          this computer can't encrypt the key, it's only kept until you close the app
        </p>
      )}
      {note && (
        <p className={`text-right text-sm ${note.ok ? "text-slate-500 dark:text-slate-400" : "text-red-500"}`}>{note.text}</p>
      )}
    </>
  );
}
