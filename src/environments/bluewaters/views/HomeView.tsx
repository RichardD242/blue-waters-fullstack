import SearchBar from "../components/SearchBar.tsx";
import SettingsPanel from "../components/SettingsPanel.tsx";
import type { SearchEngine } from "../utils/url.ts";
import type { LockControls } from "../../../fjordranger/hooks/useLock.ts";
import { greeting } from "../../../fjordranger/utils/greeting.ts";

interface HomeViewProps {
  dark: boolean;
  onToggleDark: () => void;
  history: string[];
  onSearch: (query: string) => void;
  onVisit: (url: string) => void;
  engine: SearchEngine;
  onChangeEngine: (engine: SearchEngine) => void;
  lock: LockControls;
  isPrivate: boolean;
  name: string;
  onChangeEnvironment: () => void;
  onClearName: () => void;
}

const GITHUB_URL = "https://github.com/RichardD242/fjordranger";

export default function HomeView({
  dark,
  onToggleDark,
  history,
  onSearch,
  onVisit,
  engine,
  onChangeEngine,
  lock,
  isPrivate,
  name,
  onChangeEnvironment,
  onClearName,
}: HomeViewProps) {
  function focusSearch() {
    document.getElementById("search-input")?.focus();
  }

  return (
    <main className="relative flex flex-1 flex-col items-center justify-center gap-14 bg-white px-4 dark:bg-slate-900">
      <nav className="absolute left-4 top-4 flex items-center gap-6 text-sm text-slate-500 dark:text-slate-400">
        <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="transition-colors duration-150 hover:text-[#2a3ce4]">
          github
        </a>
        <button type="button" onClick={focusSearch} className="transition-colors duration-150 hover:text-[#2a3ce4]">
          search
        </button>
      </nav>
      <SettingsPanel
        dark={dark}
        onToggleDark={onToggleDark}
        lock={lock}
        engine={engine}
        onChangeEngine={onChangeEngine}
        onChangeEnvironment={onChangeEnvironment}
        onClearName={onClearName}
      />
      <div className="flex flex-col items-center gap-5">
        {!isPrivate && (
          <p className="text-lg text-slate-400 dark:text-slate-500">
            {greeting().toLowerCase()}
            {name ? `, ${name}` : ""}
          </p>
        )}
        <div className="flex items-center gap-5">
          <img src="./bluewaters/logo.png" alt="" className="h-44 w-44" />
          <span className="font-serif text-9xl text-[#2a3ce4]">
            {isPrivate ? (
              <>
                <span className="underline">Private</span> Waters
              </>
            ) : (
              "Blue Waters"
            )}
          </span>
        </div>
      </div>
      <p className="-mt-10 text-lg text-slate-400 dark:text-slate-500">the best low cortisol search engine</p>
      <SearchBar history={history} isPrivate={isPrivate} onSearch={onSearch} onVisit={onVisit} />
    </main>
  );
}
