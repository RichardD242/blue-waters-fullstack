import { useLayoutEffect, useState } from "react";
import { Search } from "lucide-react";
import { useSuggestionBox } from "../hooks/useSuggestions.ts";
import SuggestionList from "./SuggestionList.tsx";

interface SearchBarProps {
  placeholder?: string;
}

// the big search field on the home page: same suggestions and the same search as the address bar
export default function SearchBar({ placeholder = "search something" }: SearchBarProps) {
  const [value, setValue] = useState("");
  const box = useSuggestionBox({ input: value });
  // the list fits into the window: below the field when it fits there (or there's more room below),
  // otherwise above it. it never grows past the window, so the page itself never scrolls
  const [place, setPlace] = useState<{ placement: "below" | "above"; room: number }>({ placement: "below", room: 320 });
  const ROW = 50; // one suggestion row on the home page
  const GAP = 16;
  useLayoutEffect(() => {
    if (!box.visible) return;
    const measure = () => {
      const rect = box.containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const needed = box.items.length * ROW + 10;
      const below = Math.max(0, Math.floor(window.innerHeight - rect.bottom - GAP));
      const above = Math.max(0, Math.floor(rect.top - GAP));
      const next = below >= Math.min(needed, 3 * ROW) || below >= above ? { placement: "below" as const, room: below } : { placement: "above" as const, room: above };
      setPlace((current) => (current.placement === next.placement && current.room === next.room ? current : next));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [box.visible, box.items.length]);

  return (
    <div ref={box.containerRef} className="relative w-full max-w-3xl">
      <form onSubmit={box.handleSubmit}>
        <div className="relative">
          <Search size={22} className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 dark:text-slate-500" />
          <input
            id="search-input"
            type="text"
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              box.handleTyping();
            }}
            onKeyDown={box.handleKeyDown}
            placeholder={placeholder}
            aria-label="search"
            autoFocus
            autoComplete="off"
            className="w-full rounded-2xl border border-slate-200 bg-white py-5 pl-14 pr-6 text-xl text-slate-700 shadow-sm outline-none transition-shadow duration-150 placeholder:text-slate-300 focus:border-(--accent) focus:ring-4 focus:ring-(--accent)/10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
        </div>
      </form>
      {box.visible && (
        <SuggestionList
          items={box.items}
          highlighted={box.highlighted}
          onPick={box.pick}
          onHover={box.setHighlighted}
          large
          maxHeight={place.room}
          placement={place.placement}
        />
      )}
    </div>
  );
}
