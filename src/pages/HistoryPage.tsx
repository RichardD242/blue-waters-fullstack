import HistoryView from "../browser/views/HistoryView.tsx";
import { useSearchHistory } from "../browser/hooks/useSearchHistory.ts";
import { searchAddress } from "../browser/utils/fjordUrl.ts";
import { go, useTitle } from "./usePage.ts";

// fjord://history
export default function HistoryPage() {
  const { history, addEntry, clearHistory } = useSearchHistory();
  useTitle("history");
  return (
    <HistoryView
      history={history}
      clearHistory={clearHistory}
      onSearch={(query) => {
        addEntry(query);
        go(searchAddress(query));
      }}
    />
  );
}
