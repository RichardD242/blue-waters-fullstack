import { useState } from "react";
import { DEFAULT_SEARCH_ENGINE, isSearchEngine } from "../utils/url.ts";
import type { SearchEngine } from "../utils/url.ts";

const STORAGE_KEY = "bluewaters:search-engine";

export function readSearchEngine(): SearchEngine {
  const stored = localStorage.getItem(STORAGE_KEY);
  return isSearchEngine(stored) ? stored : DEFAULT_SEARCH_ENGINE;
}

export function useSearchEngine() {
  const [engine, setEngineState] = useState<SearchEngine>(() => readSearchEngine());

  function setEngine(next: SearchEngine) {
    localStorage.setItem(STORAGE_KEY, next);
    setEngineState(next);
  }

  return { engine, setEngine };
}
