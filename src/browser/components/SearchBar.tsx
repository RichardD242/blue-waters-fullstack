import { useState } from "react";
import { Search } from "lucide-react";
import { useSuggestionBox } from "../hooks/useSuggestions.ts";
import SuggestionList from "./SuggestionList.tsx";

interface SearchBarProps {
  history: string[];
  allowOnline: boolean;
  onSearch: (query: string) => void;
  onVisit: (url: string) => void;
}

export default function SearchBar({ history, allowOnline, onSearch, onVisit }: SearchBarProps) {
  const [value, setValue] = useState("");
  const box = useSuggestionBox({ input: value, history, allowOnline, onSearch, onVisit });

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
            placeholder="search something"
            autoFocus
            autoComplete="off"
            className="w-full rounded-2xl border border-slate-200 bg-white py-5 pl-14 pr-6 text-xl text-slate-700 shadow-sm outline-none transition-shadow duration-150 placeholder:text-slate-300 focus:border-(--accent) focus:ring-4 focus:ring-(--accent)/10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
        </div>
      </form>
      {box.visible && (
        <SuggestionList items={box.items} highlighted={box.highlighted} onPick={box.pick} onHover={box.setHighlighted} large />
      )}
    </div>
  );
}
