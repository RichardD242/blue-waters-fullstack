import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { ENVIRONMENTS } from "../environments.ts";
import type { EnvironmentId } from "../environments.ts";
import { greeting } from "../utils/greeting.ts";

interface EnvironmentPickerProps {
  name: string;
  onChoose: (id: EnvironmentId) => void;
}

// left half first, then right half
const ORDER: EnvironmentId[] = ["white-highlands", "blue-waters"];

const STYLES: Record<EnvironmentId, { accent: string; ring: string; tint: string }> = {
  "white-highlands": {
    accent: "group-hover:text-slate-600 dark:group-hover:text-slate-300",
    ring: "ring-slate-500 dark:ring-slate-300",
    tint: "bg-slate-100 border-slate-300 group-hover:border-slate-500 dark:bg-slate-800 dark:border-slate-600 dark:group-hover:border-slate-400",
  },
  "blue-waters": {
    accent: "group-hover:text-[#2a3ce4] dark:group-hover:text-[#7d8bf4]",
    ring: "ring-[#2a3ce4] dark:ring-[#7d8bf4]",
    tint: "bg-[#2a3ce4]/5 border-[#2a3ce4]/30 group-hover:border-[#2a3ce4] dark:bg-[#2a3ce4]/15 dark:border-[#7d8bf4]/40 dark:group-hover:border-[#7d8bf4]",
  },
};

const SELECT_DELAY_MS = 650;

function ImagePlaceholder({ tint }: { tint: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: Math.round(entry.contentRect.width), height: Math.round(entry.contentRect.height) });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`relative h-full w-full border-2 border-dashed transition-[transform,border-color] duration-300 ease-out group-hover:scale-[1.02] ${tint}`}
    >
      <svg className="absolute inset-0 h-full w-full text-slate-300 dark:text-slate-600" preserveAspectRatio="none" aria-hidden="true">
        <line x1="0" y1="0" x2="100%" y2="100%" stroke="currentColor" strokeWidth="1" />
        <line x1="100%" y1="0" x2="0" y2="100%" stroke="currentColor" strokeWidth="1" />
      </svg>
      <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white px-3 py-1 font-mono text-xs text-slate-500 shadow-sm dark:bg-slate-900 dark:text-slate-400">
        {size.width} × {size.height}
      </span>
    </div>
  );
}

export default function EnvironmentPicker({ name, onChoose }: EnvironmentPickerProps) {
  const [selected, setSelected] = useState<EnvironmentId | null>(null);
  const onChooseRef = useRef(onChoose);
  onChooseRef.current = onChoose;

  // let the selected state show briefly before entering the environment
  useEffect(() => {
    if (!selected) return;
    const timer = setTimeout(() => onChooseRef.current(selected), SELECT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [selected]);

  return (
    <main className="flex h-screen flex-col bg-white dark:bg-slate-900">
      <header className="px-8 pb-2 pt-8 text-center">
        <p className="font-serif text-3xl text-slate-900 dark:text-slate-100">
          {greeting()}
          {name ? ` ${name}` : ""},
        </p>
        <p className="mt-1 text-lg text-slate-500 dark:text-slate-400">please choose your environment</p>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-2">
        {ORDER.map((id) => {
          const environment = ENVIRONMENTS[id];
          const style = STYLES[id];
          const isSelected = selected === id;
          const isDimmed = selected !== null && !isSelected;

          return (
            <button
              key={id}
              type="button"
              disabled={selected !== null}
              onClick={() => setSelected(id)}
              aria-label={`${environment.name}, ${environment.description}`}
              className={`group flex min-h-0 flex-col p-8 text-left outline-none transition-opacity duration-300 disabled:cursor-default ${
                isDimmed ? "opacity-30" : "opacity-100"
              }`}
            >
              <div
                className={`relative min-h-0 w-full flex-1 overflow-hidden rounded-3xl transition-shadow duration-300 group-focus-visible:ring-4 ${style.ring} ${
                  isSelected ? "ring-4" : ""
                }`}
              >
                <ImagePlaceholder tint={style.tint} />
                {isSelected && (
                  <span className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-white text-slate-900 shadow-md dark:bg-slate-900 dark:text-slate-100">
                    <Check size={18} />
                  </span>
                )}
              </div>
              <div className="pt-6 text-center">
                <p className={`font-serif text-5xl text-slate-900 transition-colors duration-200 dark:text-slate-100 ${style.accent}`}>
                  {environment.name}
                </p>
                <p className="mt-2 text-base text-slate-500 dark:text-slate-400">{environment.description}</p>
              </div>
            </button>
          );
        })}
      </div>
    </main>
  );
}
