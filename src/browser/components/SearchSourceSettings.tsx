import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { SearchEngine, SearchSettings } from "../../electron.d.ts";

interface SearchSourceSettingsProps {
  /** same look as the other settings rows */
  Row: (props: { label: string; children: React.ReactNode }) => React.ReactNode;
  buttonPrimary: string;
  buttonSecondary: string;
  inputClass: string;
}

// which website searches the web. Its own results page opens in the tab; nothing to set up.
export default function SearchSourceSettings({ Row, buttonPrimary, inputClass }: SearchSourceSettingsProps) {
  const bridge = window.electron?.searchSettings;
  const [settings, setSettings] = useState<SearchSettings | null>(null);
  const [custom, setCustom] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    bridge?.get().then((loaded) => {
      setSettings(loaded);
      setCustom(loaded.customTemplate);
    });
  }, [bridge]);

  if (!bridge || !settings) return null;

  async function save(patch: { engine?: SearchEngine; customTemplate?: string }) {
    setError("");
    const result = await bridge!.set(patch);
    if (result.ok) setSettings(result.settings);
    else setError(result.error);
    return result.ok;
  }

  async function saveCustom(event: FormEvent) {
    event.preventDefault();
    await save({ customTemplate: custom, engine: "custom" });
  }

  const options: { id: SearchEngine; label: string }[] = [...settings.engines, { id: "custom", label: "Custom" }];

  return (
    <>
      <Row label="Search engine">
        <div className="flex flex-wrap gap-1 rounded-full bg-slate-100 p-1 dark:bg-slate-800">
          {options.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => (id === "custom" && !settings.customTemplate ? setSettings({ ...settings, engine: "custom" }) : save({ engine: id }))}
              aria-pressed={settings.engine === id}
              className={
                settings.engine === id
                  ? "rounded-full bg-(--accent) px-3 py-1.5 text-xs font-medium text-(--accent-contrast)"
                  : "rounded-full px-3 py-1.5 text-xs text-slate-500 transition-colors duration-150 hover:text-(--accent) dark:text-slate-400"
              }
            >
              {label}
            </button>
          ))}
        </div>
      </Row>
      {settings.engine === "custom" && (
        <Row label="Search address">
          <form onSubmit={saveCustom} className="flex items-center gap-2">
            <input
              type="url"
              value={custom}
              onChange={(event) => setCustom(event.target.value)}
              placeholder="https://example.com/search?q=%s"
              spellCheck={false}
              aria-label="custom search address"
              className={`${inputClass} w-72`}
            />
            <button type="submit" className={buttonPrimary}>
              save
            </button>
          </form>
        </Row>
      )}
      <p className="text-sm text-slate-400 dark:text-slate-500">
        searches open on the engine's own website, in the tab. pages you saved are always searchable on this device.
      </p>
      {error && <p className="text-right text-sm text-red-500">{error}</p>}
    </>
  );
}
