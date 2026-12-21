import { useState } from "react";
import { DEFAULT_SEARCH_ENGINE, isSearchEngine } from "../utils/url.ts";
import type { SearchEngine } from "../utils/url.ts";
import type { Store } from "../storage.ts";

const KEY = "search-engine";

export function useSearchEngine(store: Store) {
  const [engine, setEngineState] = useState<SearchEngine>(() => {
    const stored = store.read<unknown>(KEY, DEFAULT_SEARCH_ENGINE);
    return isSearchEngine(stored) ? stored : DEFAULT_SEARCH_ENGINE;
  });

  function setEngine(next: SearchEngine) {
    store.write(KEY, next);
    setEngineState(next);
  }

  return { engine, setEngine };
}
