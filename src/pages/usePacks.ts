import { useEffect, useState } from "react";
import type { TripPack } from "../browser/types.ts";

export function usePacks() {
  const bridge = window.electron?.packs;
  const [packs, setPacks] = useState<TripPack[] | null>(null);
  useEffect(() => {
    if (!bridge?.list) return;
    const load = () => bridge.list!().then(setPacks);
    load();
    return bridge.onChanged((change) => (change.kind === "packs" || change.kind === "library") && load());
  }, [bridge]);
  return packs;
}

export function formatSize(bytes: number): string {
  if (!bytes) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function readinessText(pack: TripPack): string {
  if (pack.readiness === "empty") return "nothing in it yet";
  if (pack.readiness === "ready") return "ready offline";
  if (pack.readiness === "checking") return "checking the maps";
  if (pack.missing) return `${pack.total - pack.missing} of ${pack.total} available offline`;
  return "not ready yet";
}
