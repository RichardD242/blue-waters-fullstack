import { useState } from "react";
import type { FormEvent } from "react";
import { ArrowRight } from "lucide-react";

interface NameScreenProps {
  onSubmit: (name: string) => void;
  onSkip: () => void;
}

export default function NameScreen({ onSubmit, onSkip }: NameScreenProps) {
  const [value, setValue] = useState("");

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!value.trim()) return;
    onSubmit(value);
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-white px-4 dark:bg-slate-900">
      <h1 className="text-center font-serif text-5xl text-slate-900 dark:text-slate-100">what's your name?</h1>
      <form onSubmit={handleSubmit} className="mt-10 flex w-full max-w-sm flex-col items-center gap-4">
        <input
          type="text"
          autoFocus
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="your name"
          className="w-full rounded-full border border-slate-200 bg-white px-5 py-3 text-center text-base text-slate-900 outline-none focus:border-[#2a3ce4] focus:ring-4 focus:ring-[#2a3ce4]/10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        />
        <button
          type="submit"
          disabled={!value.trim()}
          className="group flex items-center gap-2 rounded-full bg-slate-900 px-8 py-3 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#2a3ce4] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-[#7d8bf4]"
        >
          continue
          <ArrowRight size={16} className="transition-transform duration-200 group-hover:translate-x-1" />
        </button>
        <button
          type="button"
          onClick={onSkip}
          className="text-sm text-slate-400 underline-offset-4 transition-colors duration-150 hover:text-slate-600 hover:underline dark:text-slate-500 dark:hover:text-slate-300"
        >
          skip
        </button>
      </form>
    </main>
  );
}
