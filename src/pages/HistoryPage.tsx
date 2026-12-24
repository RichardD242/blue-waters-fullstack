import { useEffect, useState } from "react";
import HistoryView from "../browser/views/HistoryView.tsx";
import { useSearchHistory } from "../browser/hooks/useSearchHistory.ts";
import { dispatchSearch } from "../browser/search.ts";
import { go, useTitle } from "./usePage.ts";

// fjord://history: past searches and the pages you visited
export default function HistoryPage() {
  const { history, clearHistory } = useSearchHistory();
  const [visits, setVisits] = useState<{ url: string; title: string; time: number }[]>([]);
  useTitle("history");
  const bridge = window.electron?.history;

  useEffect(() => {
    if (!bridge?.visits) return;
    const load = () => bridge.visits!().then(setVisits);
    load();
    return bridge.onChanged((change) => change.kind === "history" && load());
  }, [bridge]);

  return (
    <HistoryView
      history={history}
      visits={visits}
      clearHistory={clearHistory}
      onSearch={(query) => dispatchSearch(query)}
      onOpen={go}
      onRemoveVisit={(url) => bridge?.removeVisit?.(url)}
    />
  );
}
