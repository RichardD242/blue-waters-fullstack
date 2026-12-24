import OfflineView from "../browser/views/OfflineView.tsx";
import { useTitle } from "./usePage.ts";

// fjord://offline
export default function OfflinePage() {
  useTitle("offline pages");
  return <OfflineView onOpen={(page) => window.electron?.library?.open(page.id)} />;
}
