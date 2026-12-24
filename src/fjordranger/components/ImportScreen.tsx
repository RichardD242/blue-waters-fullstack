import { useState } from "react";
import { ArrowRight } from "lucide-react";
import ChromeImport from "./ChromeImport.tsx";
import type { EnvironmentId } from "../environments.ts";

// the optional step after the environment picker
export default function ImportScreen({ environment, onFinish }: { environment: EnvironmentId; onFinish: () => void }) {
  const [done, setDone] = useState(false);
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-10 bg-white px-4 dark:bg-slate-900">
      <h1 className="text-center font-serif text-5xl text-slate-900 dark:text-slate-100">bring your bookmarks along?</h1>
      <ChromeImport defaultEnvironment={environment} onDone={(imported) => (imported ? setDone(true) : onFinish())} />
      <button
        type="button"
        onClick={onFinish}
        className="group flex items-center gap-2 text-sm text-slate-400 underline-offset-4 transition-colors duration-150 hover:text-slate-600 hover:underline dark:text-slate-500 dark:hover:text-slate-300"
      >
        {done ? "continue" : "skip"}
        {done && <ArrowRight size={14} className="transition-transform duration-200 group-hover:translate-x-1" />}
      </button>
    </main>
  );
}
