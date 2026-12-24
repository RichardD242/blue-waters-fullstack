import { useEffect, useState } from "react";
import DownloadsView from "../browser/views/DownloadsView.tsx";
import type { DownloadItem } from "../browser/types.ts";
import { useTitle } from "./usePage.ts";

// fjord://downloads
export default function DownloadsPage() {
  const bridge = window.electron?.downloads;
  const [downloads, setDownloads] = useState<DownloadItem[]>([]);
  useTitle("downloads");

  useEffect(() => {
    if (!bridge) return;
    bridge.get().then(setDownloads);
    return bridge.onChanged(setDownloads);
  }, [bridge]);

  return (
    <DownloadsView
      downloads={downloads}
      onCancel={(id) => bridge?.cancel(id)}
      onPause={(id) => bridge?.pause?.(id)}
      onResume={(id) => bridge?.resume?.(id)}
      onRetry={(id) => bridge?.retry?.(id)}
      onOpen={(id) => bridge?.open(id)}
      onShow={(id) => bridge?.show(id)}
      onClear={() => bridge?.clear?.()}
    />
  );
}
