import { useEffect, useLayoutEffect, useRef, useState } from "react";
import SuggestionList from "../browser/components/SuggestionList.tsx";
import type { SuggestionOverlayData } from "../electron.d.ts";

// fjord://suggestions: the address bar's dropdown, drawn in a transparent overlay above the page.
// The address bar keeps the keyboard; clicks and hovers here are sent back to it.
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
    if (list) overlay?.size?.(list.offsetHeight + 8 + 24);
  });

  if (!data) return null;
  return (
    <div className={data.themeClass}>
      <div ref={listRef} className="relative mx-3">
        <SuggestionList
          items={data.items}
          highlighted={data.highlighted}
          onPick={(item) => overlay?.pick?.(data.items.indexOf(item))}
          onHover={(index) => overlay?.hover?.(index)}
        />
      </div>
    </div>
  );
}
