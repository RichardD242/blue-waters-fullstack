import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Check, HardDriveDownload, Loader2, Minus } from "lucide-react";
import type { CaptureJob, OpenTab } from "../browser/types.ts";
import { usePacks } from "./usePacks.ts";
import { go, useTitle } from "./usePage.ts";
import { field, hostOf, muted, primary, ring, secondary, shortDate, textButton, warn } from "./ui.ts";

const NEW = "new";

/** the job that's running or just ended, kept up to date */
export function useCapture() {
  const bridge = window.electron?.capture;
  const [job, setJob] = useState<CaptureJob | null>(null);
  useEffect(() => {
    bridge?.status().then(setJob);
    return bridge?.onChanged(setJob);
  }, [bridge]);
  return job;
}

// fjord://packs?save=tabs[&pack=<id>]: choose open websites, save them offline into one trip pack
export default function SaveTabsPage({ packId }: { packId: string | null }) {
  const bridge = window.electron?.capture;
  const packs = usePacks();
  const job = useCapture();
  const [open, setOpen] = useState<{ private: boolean; tabs: OpenTab[] } | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState<string | null>(packId);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const nameField = useRef<HTMLInputElement>(null);
  useTitle("save open tabs");

  // tabs come and go while this page is open: look again whenever it's shown
  useEffect(() => {
    const load = () => bridge?.tabs().then(setOpen);
    load();
    window.addEventListener("focus", load);
    document.addEventListener("visibilitychange", load);
    return () => {
      window.removeEventListener("focus", load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [bridge, job?.state]);

  const own = useMemo(() => (packs ?? []).filter((p) => !p.sample), [packs]);
  const into = target ?? (packs === null ? "" : own[0]?.id ?? NEW);
  const pack = packs?.find((p) => p.id === into) ?? null;
  const tabs = open?.tabs ?? [];
  const picked = tabs.filter((t) => chosen.has(t.id));
  const back = () => go(pack ? `fjord://packs/${pack.id}` : "fjord://packs");

  function toggle(id: string) {
    setChosen((now) => {
      const next = new Set(now);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  async function start() {
    setError("");
    if (into === NEW && !name.trim()) {
      setError("give the trip a name first");
      nameField.current?.focus();
      return;
    }
    setStarting(true);
    const id = into === NEW ? (await window.electron?.packs?.create?.({ name: name.trim() }))?.id : into;
    const result = id ? await bridge?.start(id, picked.map((t) => t.id)).catch(() => null) : null;
    setStarting(false);
    if (id) setTarget(id);
    if (!result?.ok) setError(result?.error ?? "saving couldn't be started");
    else setChosen(new Set());
  }

  return (
    <main className="flex flex-1 flex-col items-center bg-white px-4 pt-10 dark:bg-slate-900">
      <div className="flex w-full max-w-2xl flex-1 flex-col gap-6">
        <button type="button" onClick={back} className={`flex items-center gap-2 self-start rounded text-sm hover:text-(--accent) ${muted} ${ring}`}>
          <ArrowLeft size={14} /> {pack ? pack.name : "trip packs"}
        </button>
        {job ? (
          <Progress job={job} />
        ) : (
          <>
            <div>
              <h1 className="font-serif text-4xl text-slate-900 dark:text-slate-100">save open tabs</h1>
              <p className={`pt-2 text-sm ${muted}`}>
                choose the pages you want to have offline. each is kept as you see it now, including anything shown because you're signed in.
              </p>
            </div>

            {open?.private ? (
              <p className={`text-sm ${muted}`}>private pages are never saved. open this page in a normal tab to save other tabs.</p>
            ) : open && tabs.length === 0 ? (
              <p className={`text-sm ${muted}`}>no websites are open right now. open the pages you need for your trip in tabs, then come back here.</p>
            ) : open ? (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <label className={`flex items-center gap-3 text-sm ${muted}`}>
                    save to
                    <select value={into} onChange={(e) => setTarget(e.target.value)} className={`${field} max-w-64`} aria-label="trip pack">
                      {(packs ?? []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                      <option value={NEW}>a new trip pack</option>
                    </select>
                  </label>
                  {into === NEW && (
                    <input
                      ref={nameField}
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        setError("");
                      }}
                      onKeyDown={(e) => e.key === "Enter" && picked.length > 0 && start()}
                      placeholder="name of the trip"
                      aria-label="name of the trip"
                      className={`${field} min-w-48 flex-1`}
                    />
                  )}
                </div>
                <div>
                  <div className={`flex items-center justify-between px-3 pb-1 text-sm ${muted}`}>
                    <h2 className="font-medium">{tabs.length === 1 ? "1 open website" : `${tabs.length} open websites`}</h2>
                    <button type="button" onClick={() => setChosen(picked.length === tabs.length ? new Set() : new Set(tabs.map((t) => t.id)))} className={textButton}>
                      {picked.length === tabs.length ? "choose none" : "choose all"}
                    </button>
                  </div>
                  <ul className="space-y-0.5">
                    {tabs.map((tab) => (
                      <li key={tab.id}>
                        <label className="flex cursor-pointer items-center gap-4 rounded-2xl px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800">
                          <input type="checkbox" checked={chosen.has(tab.id)} onChange={() => toggle(tab.id)} className="h-4 w-4 shrink-0 accent-(--accent)" />
                          <span className="min-w-0">
                            <span className="block truncate text-slate-700 dark:text-slate-200">{tab.title}</span>
                            <span className={`flex flex-wrap gap-x-3 text-sm ${muted}`}>
                              <span>{hostOf(tab.url)}</span>
                              {tab.saved && <span>saved {shortDate(tab.saved.savedAt)}, that copy is used</span>}
                              {tab.problem && <span className={warn}>{tab.problem}</span>}
                            </span>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            ) : null}

            {tabs.length > 0 && (
              <div className="sticky bottom-0 mt-auto flex flex-wrap items-center gap-4 border-t border-slate-100 bg-white py-4 dark:border-slate-800 dark:bg-slate-900">
                <button type="button" onClick={start} disabled={picked.length === 0 || starting} className={primary}>
                  <HardDriveDownload size={15} /> {picked.length === 0 ? "save pages" : picked.length === 1 ? "save 1 page" : `save ${picked.length} pages`}
                </button>
                {error ? <p role="alert" className={`text-sm ${warn}`}>{error}</p> : <p className={`text-sm ${muted}`}>private tabs are never listed here</p>}
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Progress({ job }: { job: CaptureJob }) {
  const bridge = window.electron?.capture;
  const [stopping, setStopping] = useState(false);
  const of = (...states: string[]) => job.pages.filter((p) => states.includes(p.state)).length;
  const done = of("saved", "reused", "failed");
  const good = of("saved", "reused");
  const running = job.state === "saving";
  const left = of("failed", "cancelled");
  const sum = [
    of("saved") ? `${count(of("saved"), "page", "pages")} saved` : "",
    of("reused") ? `${count(of("reused"), "copy", "copies")} you already had` : "",
    of("failed") ? `${of("failed")} couldn't be saved` : "",
    of("cancelled") ? `${of("cancelled")} not started` : "",
  ].filter(Boolean);

  return (
    <>
      <div>
        <h1 className="font-serif text-4xl text-slate-900 dark:text-slate-100">{running ? `saving to ${job.packName}` : good === job.pages.length ? `everything is in ${job.packName}` : good > 0 ? `partly saved to ${job.packName}` : "nothing was saved"}</h1>
        <p role="status" className={`pt-2 text-sm ${muted}`}>
          {running ? `${done} of ${count(job.pages.length, "page", "pages")}. you can go on browsing, this continues by itself.` : sum.join(", ")}
        </p>
        <div role="progressbar" aria-valuemin={0} aria-valuemax={job.pages.length} aria-valuenow={done} aria-label="pages saved" className={`mt-4 h-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800 ${running ? "" : "hidden"}`}>
          <div className="h-full rounded-full bg-(--accent) transition-[width] duration-300" style={{ width: `${(done / job.pages.length) * 100}%` }} />
        </div>
      </div>
      <ul className="space-y-0.5">
        {job.pages.map((page) => (
          <li key={page.url} className="flex items-start gap-4 px-3 py-2">
            <span className="pt-1">
              {page.state === "saving" ? (
                <Loader2 size={15} className="animate-spin text-(--accent)" />
              ) : page.state === "saved" || page.state === "reused" ? (
                <Check size={15} className="text-(--accent)" />
              ) : page.state === "failed" ? (
                <AlertTriangle size={15} className={warn} />
              ) : (
                <Minus size={15} className="text-slate-300 dark:text-slate-600" />
              )}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-slate-700 dark:text-slate-200">{page.title}</span>
              <span className={`block text-sm ${page.state === "failed" ? warn : muted}`}>
                {{ waiting: "waiting", saving: "saving", saved: "available offline", reused: "already saved, added to the pack", failed: page.error, cancelled: "not saved" }[page.state]}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <div className="sticky bottom-0 mt-auto flex flex-wrap items-center gap-3 border-t border-slate-100 bg-white py-4 dark:border-slate-800 dark:bg-slate-900">
        {running ? (
          <button
            type="button"
            disabled={stopping}
            onClick={async () => {
              setStopping(true);
              await bridge?.cancel();
              setStopping(false);
            }}
            className={secondary}
          >
            stop
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={async () => {
                await bridge?.dismiss();
                go(`fjord://packs/${job.packId}`);
              }}
              className={primary}
            >
              open {job.packName}
            </button>
            {left > 0 && (
              <button type="button" onClick={() => bridge?.retry()} className={secondary}>
                {of("failed") ? "try again" : "save the rest"}
              </button>
            )}
            <button type="button" onClick={() => bridge?.dismiss()} className={secondary}>
              choose other tabs
            </button>
          </>
        )}
      </div>
    </>
  );
}
