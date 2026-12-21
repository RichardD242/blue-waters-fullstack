import OfflineView from "../browser/views/OfflineView.tsx";
import { go, useTitle } from "./usePage.ts";

// fjord://offline
export default function OfflinePage() {
  useTitle("offline pages");
  return <OfflineView onOpen={(page) => go(page.fileUrl)} />;
}
