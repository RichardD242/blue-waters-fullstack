import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";

interface FindBarProps {
  /** the tab being searched: a new tab closes the bar */
  tabId: string | null;
  onClose: () => void;
  /** bumped by ctrl+f while the bar is already open, to focus and select again */
  focusKey: number;
  /** f3 / ctrl+g from the page: +1 next, -1 previous */
  step: { n: number; delta: number };
}

// ctrl+f: a slim bar between the toolbar and the page. chromium does the searching and highlighting.
export default function FindBar({ tabId, onClose, focusKey, step }: FindBarProps) {
  const find = window.electron?.find;
  const [text, setText] = useState("");
  const [result, setResult] = useState<{ matches: number; active: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [focusKey]);

  useEffect(() => find?.onResult((r) => setResult({ matches: r.matches, active: r.active })), [find]);

  // typing searches right away
  useEffect(() => {
    if (!text) setResult(null);
    find?.query(text);
  }, [text, tabId]);

  useEffect(() => {
    if (step.n > 0 && text) find?.query(text, { forward: step.delta > 0, next: true });
  }, [step.n]);

  useEffect(() => () => find?.stop(), [find]);

  const next = (forward: boolean) => text && find?.query(text, { forward, next: true });
  const none = Boolean(text) && result !== null && result.matches === 0;

  return (
    <div className="flex items-center justify-end border-b border-slate-100 bg-white px-4 py-1.5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex w-full max-w-sm items-center gap-1">
        <input
          ref={input}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              next(!event.shiftKey);
            }
            if (event.key === "Escape") onClose();
          }}
          spellCheck={false}
          aria-label="find on page"
          placeholder="find on page"
          className={`min-w-0 flex-1 rounded-full border bg-white px-4 py-1.5 text-sm text-slate-700 outline-none transition-colors duration-150 placeholder:text-slate-300 focus:border-(--accent) dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 ${none ? "border-red-300 dark:border-red-500/60" : "border-slate-200 dark:border-slate-700"}`}
        />
        <span className="w-20 shrink-0 text-center text-xs tabular-nums text-slate-400 dark:text-slate-500" aria-live="polite">
          {text && result ? (result.matches === 0 ? "no matches" : `${result.active} of ${result.matches}`) : ""}
        </span>
        <button
          type="button"
          onClick={() => next(false)}
          disabled={!result?.matches}
          aria-label="previous match"
          title="previous (shift enter)"
          className="rounded-full p-1.5 text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-(--accent) disabled:opacity-40 dark:hover:bg-slate-800"
        >
          <ChevronUp size={15} />
        </button>
        <button
          type="button"
          onClick={() => next(true)}
          disabled={!result?.matches}
          aria-label="next match"
          title="next (enter)"
          className="rounded-full p-1.5 text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-(--accent) disabled:opacity-40 dark:hover:bg-slate-800"
        >
          <ChevronDown size={15} />
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="close find bar"
          title="close (escape)"
          className="rounded-full p-1.5 text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <X size={15} />
        </button>
      </div>
    </div>
  );
}
