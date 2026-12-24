import { Download } from "lucide-react";
import type { DownloadItem } from "../types.ts";

interface DownloadsViewProps {
  downloads: DownloadItem[];
  onCancel: (id: string) => void;
  onPause?: (id: string) => void;
  onResume?: (id: string) => void;
  onRetry?: (id: string) => void;
  onOpen: (id: string) => void;
  onShow: (id: string) => void;
  onClear: () => void;
}

function size(bytes: number) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function host(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

const STATE: Record<DownloadItem["state"], string> = {
  progressing: "downloading",
  completed: "done",
  cancelled: "cancelled",
  interrupted: "failed",
};

// fjord://downloads
export default function DownloadsView({ downloads, onCancel, onPause, onResume, onRetry, onOpen, onShow, onClear }: DownloadsViewProps) {
  return (
    <main className="flex flex-1 flex-col items-center gap-8 bg-white px-4 py-16 dark:bg-slate-900">
      <div className="flex flex-col items-center gap-2 text-center">
        <Download size={22} className="text-(--accent)" />
        <p className="text-lg text-slate-600 dark:text-slate-300">downloads</p>
        {downloads.some((d) => d.state !== "progressing") && (
          <button type="button" onClick={onClear} className="text-sm text-slate-400 transition-colors duration-150 hover:text-(--accent)">
            clear finished
          </button>
        )}
      </div>
      {downloads.length === 0 ? (
        <p className="text-sm text-slate-400 dark:text-slate-500">no downloads yet</p>
      ) : (
        <ul className="w-full max-w-2xl space-y-1">
          {downloads.map((d) => {
            const progress = d.total > 0 ? Math.min(100, (d.received / d.total) * 100) : null;
            return (
              <li key={d.id} className="rounded-2xl px-3 py-3 transition-colors duration-150 hover:bg-slate-50 dark:hover:bg-slate-800">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className={`truncate text-lg ${d.state === "completed" ? "text-(--accent)" : "text-slate-700 dark:text-slate-200"}`}>{d.filename}</p>
                    <p className="truncate text-sm text-slate-400 dark:text-slate-500">
                      {host(d.url)} &nbsp; {d.state === "progressing" && d.paused ? "paused" : STATE[d.state]}
                      {d.state === "progressing" ? ` ${size(d.received)}${d.total ? ` of ${size(d.total)}` : ""}` : d.state === "completed" ? ` ${size(d.received)}` : ""}
                    </p>
                  </div>
                  <span className="flex shrink-0 items-center gap-3 text-sm">
                    {d.state === "progressing" && !d.paused && onPause && (
                      <button type="button" onClick={() => onPause(d.id)} className="text-slate-400 hover:text-(--accent) hover:underline">
                        pause
                      </button>
                    )}
                    {d.state === "progressing" && d.paused && onResume && (
                      <button type="button" onClick={() => onResume(d.id)} className="text-(--accent) hover:underline">
                        resume
                      </button>
                    )}
                    {d.state === "progressing" && (
                      <button type="button" onClick={() => onCancel(d.id)} className="text-slate-400 hover:text-red-500 hover:underline">
                        cancel
                      </button>
                    )}
                    {(d.state === "interrupted" || d.state === "cancelled") && onRetry && /^https?:/i.test(d.url) && (
                      <button type="button" onClick={() => onRetry(d.id)} className="text-(--accent) hover:underline">
                        try again
                      </button>
                    )}
                    {d.state === "completed" && (
                      <button type="button" onClick={() => onOpen(d.id)} className="text-(--accent) hover:underline">
                        open
                      </button>
                    )}
                    {d.savePath && (d.state === "completed" || d.state === "progressing") && (
                      <button type="button" onClick={() => onShow(d.id)} className="text-slate-400 hover:text-(--accent) hover:underline">
                        show in folder
                      </button>
                    )}
                  </span>
                </div>
                {d.state === "progressing" && (
                  <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" role="progressbar" aria-valuenow={progress ?? undefined}>
                    <div className={`h-full transition-[width] duration-300 ${d.paused ? "bg-slate-300 dark:bg-slate-600" : "bg-(--accent)"}`} style={{ width: progress === null ? "30%" : `${progress}%` }} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
