import { useEffect, useState } from "react";
import { Globe, Search } from "lucide-react";
import { looksLikeUrl } from "../utils/url.ts";
import { isFjordUrl } from "../utils/fjordUrl.ts";
import { useSuggestionBox } from "../hooks/useSuggestions.ts";
import SuggestionList from "./SuggestionList.tsx";

interface AddressBarProps {
  value: string;
  history: string[];
  allowOnline: boolean;
  onSearch: (query: string) => void;
  onVisit: (url: string) => void;
}

export default function AddressBar({ value, history, allowOnline, onSearch, onVisit }: AddressBarProps) {
  const [input, setInput] = useState(value);
  const box = useSuggestionBox({ input, history, allowOnline, onSearch, onVisit });

  useEffect(() => {
    setInput(value);
  }, [value]);

  return (
    <div ref={box.containerRef} className="relative w-full max-w-2xl">
      <form onSubmit={box.handleSubmit}>
        <div className="relative">
          {looksLikeUrl(input) || isFjordUrl(input) ? (
            <Globe
              size={16}
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-300 dark:text-slate-500"
            />
          ) : (
            <Search
              size={16}
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-300 dark:text-slate-500"
            />
          )}
          <input
            type="text"
            value={input}
            onChange={(event) => {
              setInput(event.target.value);
              box.handleTyping();
            }}
            onFocus={(event) => event.target.select()}
            onKeyDown={box.handleKeyDown}
            placeholder="search or enter website"
            className="w-full rounded-full border border-slate-200 bg-white py-2.5 pl-10 pr-5 text-sm text-slate-700 shadow-sm outline-none transition-shadow duration-150 placeholder:text-slate-300 focus:border-(--accent) focus:ring-4 focus:ring-(--accent)/10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
        </div>
      </form>
      {box.visible && (
        <SuggestionList items={box.items} highlighted={box.highlighted} onPick={box.pick} onHover={box.setHighlighted} />
      )}
    </div>
  );
}
