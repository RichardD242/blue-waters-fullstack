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
  // the list fits the space between the field and the bottom of the page, and scrolls
  const [room, setRoom] = useState(320);
  useLayoutEffect(() => {
    if (!box.visible) return;
    const measure = () => {
      const rect = box.containerRef.current?.getBoundingClientRect();
      if (rect) setRoom(Math.max(120, window.innerHeight - rect.bottom - 24));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [box.visible]);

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
        <SuggestionList items={box.items} highlighted={box.highlighted} onPick={box.pick} onHover={box.setHighlighted} large maxHeight={room} />
      )}
    </div>
  );
}
