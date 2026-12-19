import { ArrowLeft } from "lucide-react";

interface WhiteHighlandsProps {
  onChangeEnvironment: () => void;
}

// alpine environment: empty for now, being designed
export default function WhiteHighlands({ onChangeEnvironment }: WhiteHighlandsProps) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 bg-white px-4 dark:bg-slate-900">
      <img src="./whitehighlands/logo.png" alt="" className="h-32 w-32 dark:invert" />
      <div className="text-center">
        <h1 className="font-serif text-6xl text-black dark:text-white">White Highlands</h1>
        <p className="mt-3 text-lg text-slate-500 dark:text-slate-400">alpine environment · coming soon</p>
      </div>
      <button
        type="button"
        onClick={onChangeEnvironment}
        className="group flex items-center gap-2 rounded-full px-4 py-2 text-slate-500 transition-colors duration-150 hover:text-black dark:text-slate-400 dark:hover:text-white"
      >
        <ArrowLeft size={16} className="transition-transform duration-200 group-hover:-translate-x-1" />
        choose another environment
      </button>
    </main>
  );
}
