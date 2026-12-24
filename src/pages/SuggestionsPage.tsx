import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import SuggestionList from "../browser/components/SuggestionList.tsx";
import type { SuggestionOverlayData } from "../electron.d.ts";

// fjord://suggestions: dropdowns drawn in a transparent overlay above the page (the address bar's
// suggestions and the browser menu). The window keeps the keyboard; clicks and hovers go back to it.
export default function SuggestionsPage() {
  const overlay = window.electron?.suggestionsOverlay;
  const [data, setData] = useState<SuggestionOverlayData | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    const off = overlay?.onData?.(setData);
    overlay?.ready?.();
    return off;
  }, [overlay]);

  useEffect(() => {
    if (data) document.documentElement.classList.toggle("dark", data.dark);
  }, [data]);

  // report the height so the overlay is exactly as tall as the list (+ room for the shadow)
  useLayoutEffect(() => {
    const list = listRef.current?.querySelector("ul");
    // the full height; the main process caps it at the window and the list scrolls
    if (list) overlay?.size?.(list.scrollHeight + 2 + 8 + 24);
  });

  if (!data) return null;
  return (
    <div className={data.themeClass}>
      <div ref={listRef} className="relative mx-3">
        {data.kind === "menu" ? (
          <ul
            role="menu"
            style={{ maxHeight: "calc(100vh - 32px)" }}
            className="absolute left-0 right-0 top-full z-20 mt-2 overflow-y-auto rounded-2xl border border-slate-200 bg-white py-1.5 text-left shadow-lg dark:border-slate-700 dark:bg-slate-800"
          >
            {(data.menu ?? []).map((item, index) => (
              <li key={`${item.label}-${index}`} role="none">
                {item.section && (
                  <p className="px-4 pb-1 pt-3 text-xs text-slate-400 first:pt-1.5 dark:text-slate-500">{item.section}</p>
                )}
                <button
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => overlay?.pick?.(index)}
                  onMouseEnter={() => overlay?.hover?.(index)}
                  className={`flex w-full items-center justify-between gap-3 px-4 py-2 text-left text-sm transition-colors duration-100 disabled:opacity-40 ${
                    index === data.highlighted ? "bg-slate-50 text-slate-800 dark:bg-slate-700 dark:text-slate-100" : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  <span className="truncate">{item.label}</span>
                  {item.checked && <Check size={14} className="shrink-0 text-(--accent)" />}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <SuggestionList
            items={data.items}
            highlighted={data.highlighted}
            onPick={(item) => overlay?.pick?.(data.items.indexOf(item))}
            onHover={(index) => overlay?.hover?.(index)}
            scroll
          />
        )}
      </div>
    </div>
  );
}
