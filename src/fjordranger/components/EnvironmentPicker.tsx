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

const STYLES: Record<EnvironmentId, { accent: string; ring: string }> = {
  "white-highlands": {
    accent: "group-hover:text-slate-600 dark:group-hover:text-slate-300",
    ring: "ring-slate-500 dark:ring-slate-300",
  },
  "blue-waters": {
    accent: "group-hover:text-[#2a3ce4] dark:group-hover:text-[#7d8bf4]",
    ring: "ring-[#2a3ce4] dark:ring-[#7d8bf4]",
  },
};

const SELECT_DELAY_MS = 650;

const IMAGES: Record<EnvironmentId, string> = {
  "white-highlands": "./whitehighlands/picker.png",
  "blue-waters": "./bluewaters/picker.png",
};

function EnvironmentImage({ src }: { src: string }) {
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      className="h-full w-full object-cover brightness-[0.92] transition-[transform,filter] duration-500 ease-out group-hover:scale-[1.03] group-hover:brightness-100"
    />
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
                <EnvironmentImage src={IMAGES[id]} />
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
