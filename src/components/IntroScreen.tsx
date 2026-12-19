import { ArrowRight } from "lucide-react";

interface IntroScreenProps {
  onBegin: () => void;
}

export default function IntroScreen({ onBegin }: IntroScreenProps) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 bg-white px-4 dark:bg-slate-900">
      {/* matches the Fjord Ranger banner: PT Serif 384px, tracking -138 (= -0.138em),
          scaled down on narrower windows so it never overflows */}
      <h1
        className="whitespace-nowrap text-center leading-none text-black dark:text-white"
        style={{ fontFamily: '"PT Serif", Georgia, serif', fontSize: "min(384px, 22vw)", letterSpacing: "-0.138em" }}
      >
        Fjord Ranger
      </h1>
      <button
        type="button"
        onClick={onBegin}
        autoFocus
        className="group flex items-center gap-2 rounded-full px-4 py-2 text-lg text-slate-500 transition-colors duration-150 hover:text-[#2a3ce4] focus-visible:outline-2 focus-visible:outline-[#2a3ce4] dark:text-slate-400"
      >
        begin your journey here
        <ArrowRight size={18} className="transition-transform duration-200 group-hover:translate-x-1" />
      </button>
    </main>
  );
}
