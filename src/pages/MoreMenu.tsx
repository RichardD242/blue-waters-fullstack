import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

export interface MoreItem {
  label: string;
  icon?: ReactNode;
  danger?: boolean;
  run: () => void;
}

/** a button with a small menu on one of fjord ranger's own pages: arrows move, escape closes */
export default function MoreMenu({ label, items, className, children }: { label: string; items: MoreItem[]; className: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const entries = () => [...(root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])];

  useEffect(() => {
    if (!open) return;
    entries()[0]?.focus();
    const close = (event: MouseEvent) => !root.current?.contains(event.target as Node) && setOpen(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);

  function onKeyDown(event: React.KeyboardEvent) {
    if (!open) return;
    const list = entries();
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "Escape") {
      setOpen(false);
      button.current?.focus();
    } else if (event.key === "ArrowDown") list[(at + 1) % list.length]?.focus();
    else if (event.key === "ArrowUp") list[(at - 1 + list.length) % list.length]?.focus();
    else {
      if (event.key === "Tab") setOpen(false);
      return;
    }
    event.preventDefault();
  }

  return (
    <div ref={root} className="relative" onKeyDown={onKeyDown}>
      <button ref={button} type="button" aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen((v) => !v)} className={className}>
        {children}
      </button>
      {open && (
        <ul role="menu" className="absolute left-0 top-full z-20 mt-2 w-60 rounded-2xl border border-slate-200 bg-white py-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-800">
          {items.map((item) => (
            <li key={item.label} role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  item.run();
                }}
                className={`flex w-full items-center gap-3 px-4 py-2 text-left text-sm outline-none transition-colors duration-100 hover:bg-slate-50 focus:bg-slate-50 dark:hover:bg-slate-700 dark:focus:bg-slate-700 ${item.danger ? "text-red-600 dark:text-red-400" : "text-slate-600 dark:text-slate-300"}`}
              >
                {item.icon}
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
