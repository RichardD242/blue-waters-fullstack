import { Globe, Search } from "lucide-react";
import type { Suggestion } from "../hooks/useSuggestions.ts";

interface SuggestionListProps {
  items: Suggestion[];
  highlighted: number;
  onPick: (suggestion: Suggestion) => void;
  onHover: (index: number) => void;
  large?: boolean;
}

export default function SuggestionList({ items, highlighted, onPick, onHover, large = false }: SuggestionListProps) {
  const row = large ? "px-5 py-3 text-base" : "px-4 py-2.5 text-sm";

  return (
    <ul className="absolute left-0 right-0 top-full z-20 mt-2 overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-lg dark:border-slate-700 dark:bg-slate-800">
      {items.map((suggestion, index) => (
        <li key={`${suggestion.type}-${suggestion.value}`}>
          <button
            type="button"
            data-type={suggestion.type}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onPick(suggestion)}
            onMouseEnter={() => onHover(index)}
            className={
              index === highlighted
                ? `flex w-full items-center gap-3 bg-slate-50 text-left text-slate-700 dark:bg-slate-700 dark:text-slate-100 ${row}`
                : `flex w-full items-center gap-3 text-left text-slate-600 dark:text-slate-300 ${row}`
            }
          >
            {suggestion.type === "history" ? (
              <Search size={14} className="shrink-0 text-slate-200 dark:text-slate-600" />
            ) : suggestion.type === "visit" ? (
              <Globe size={14} className="shrink-0 text-slate-300 dark:text-slate-500" />
            ) : (
              <Search size={14} className="shrink-0 text-slate-300 dark:text-slate-500" />
            )}
            <span className="truncate">{suggestion.label}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
