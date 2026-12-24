import HistoryView from "../browser/views/HistoryView.tsx";
import { useSearchHistory } from "../browser/hooks/useSearchHistory.ts";
import { dispatchSearch } from "../browser/search.ts";
import { useTitle } from "./usePage.ts";

// fjord://history
export default function HistoryPage() {
  const { history, clearHistory } = useSearchHistory();
  useTitle("history");
  return (
    <HistoryView
      history={history}
      clearHistory={clearHistory}
      onSearch={(query) => dispatchSearch(query)}
    />
  );
}
