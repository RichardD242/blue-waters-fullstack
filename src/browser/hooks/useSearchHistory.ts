import { useEffect, useState } from "react";
import type { Store } from "../storage.ts";

const KEY = "history";
const MAX_ENTRIES = 50;

/** record = false (military mode): nothing is ever added */
export function useSearchHistory(store: Store, record = true) {
  const [history, setHistory] = useState<string[]>(() => (record ? store.read<string[]>(KEY, []) : []));

  useEffect(() => {
    if (record) store.write(KEY, history);
  }, [history, record, store]);

  function addEntry(query: string) {
    if (!record) return;
    setHistory((current) => [query, ...current.filter((entry) => entry !== query)].slice(0, MAX_ENTRIES));
  }

  function clearHistory() {
    setHistory([]);
  }

  return { history, addEntry, clearHistory };
}
