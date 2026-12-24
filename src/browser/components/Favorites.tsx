import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { X } from "lucide-react";
import type { Favorite } from "../../electron.d.ts";

const MAX = 12;

/** "example.com" -> "https://example.com/" ; anything that isn't a website -> null */
function normalize(text: string): string | null {
  const value = text.trim();
  if (!value || /\s/.test(value)) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`);
    if (!/^https?:$/.test(url.protocol) || !url.hostname.includes(".")) return null;
    return url.href;
  } catch {
    return null;
  }
}

// a few sites under the search field, kept separately for every environment
export default function Favorites() {
  const bridge = window.electron?.favorites;
  const [list, setList] = useState<Favorite[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [address, setAddress] = useState("");
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const addressInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    bridge?.get().then(setList);
  }, [bridge]);

  useEffect(() => {
    if (adding) addressInput.current?.focus();
  }, [adding]);

  if (!bridge || list === null) return null;

  async function save(next: Favorite[]) {
    setList(await bridge!.set(next));
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    const url = normalize(address);
    if (!url) {
      setError("that doesn't look like a website address");
      return;
    }
    await save([...list!, { title: title.trim(), url }]);
    setAddress("");
    setTitle("");
    setError("");
    setAdding(false);
  }

  const field =
    "min-w-0 rounded-full border border-slate-200 bg-white px-4 py-1.5 text-sm text-slate-700 outline-none transition-colors duration-150 placeholder:text-slate-300 focus:border-(--accent) dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500";

  return (
    <div className="flex w-full max-w-3xl flex-col items-center gap-3" style={{ marginTop: "calc(2rem - var(--home-gap, 3.5rem))" }}>
      {list.length > 0 && (
        <ul className="flex flex-wrap justify-center gap-x-6 gap-y-1" aria-label="favorites">
          {list.map((f) => (
            <li key={f.url} className="group relative flex items-center">
              <a href={f.url} title={f.url} className="max-w-[12rem] truncate text-sm text-slate-500 transition-colors duration-150 hover:text-(--accent) dark:text-slate-400">
                {f.title}
              </a>
              <button
                type="button"
                onClick={() => save(list.filter((x) => x.url !== f.url))}
                aria-label={`remove ${f.title} from favorites`}
                title="remove"
                className="ml-1 rounded-full p-0.5 text-slate-300 opacity-0 transition-opacity duration-150 hover:text-slate-600 focus-visible:opacity-100 group-hover:opacity-100 dark:text-slate-600 dark:hover:text-slate-300"
              >
                <X size={11} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <form onSubmit={add} className="flex w-full max-w-md flex-wrap items-center justify-center gap-2">
          <input
            ref={addressInput}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setAdding(false)}
            placeholder="address"
            aria-label="favorite address"
            spellCheck={false}
            className={`${field} flex-1`}
          />
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setAdding(false)}
            placeholder="name (optional)"
            aria-label="favorite name"
            maxLength={40}
            className={`${field} w-36`}
          />
          <button type="submit" className="text-sm text-(--accent) hover:underline">
            add
          </button>
          <button type="button" onClick={() => setAdding(false)} className="text-sm text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
            cancel
          </button>
          {error && <p className="w-full text-center text-sm text-red-500">{error}</p>}
        </form>
      ) : (
        list.length < MAX && (
          <button type="button" onClick={() => setAdding(true)} className="text-sm text-slate-400 transition-colors duration-150 hover:text-(--accent) dark:text-slate-500">
            {list.length === 0 ? "add a favorite" : "add"}
          </button>
        )
      )}
    </div>
  );
}
