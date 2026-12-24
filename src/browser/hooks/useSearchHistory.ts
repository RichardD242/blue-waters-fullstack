import { useEffect, useState } from "react";

// search history of the current environment, kept by the main process
// (military mode and private tabs never add anything; the main process enforces that)
export function useSearchHistory() {
  const bridge = window.electron?.history;
  const [history, setHistory] = useState<string[]>([]);

  useEffect(() => {
    if (!bridge) return;
    let alive = true;
    const load = () => bridge.get().then((list) => alive && setHistory(list));
    load();
    const off = bridge.onChanged((change) => change.kind === "history" && load());
    return () => {
      alive = false;
      off();
    };
  }, [bridge]);

  function addEntry(query: string) {
    bridge?.add(query).then(setHistory);
  }

  function clearHistory() {
    bridge?.clear?.().then(setHistory);
  }

  return { history, addEntry, clearHistory };
}
