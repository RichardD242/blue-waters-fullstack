import { useState } from "react";
import { Backpack, FolderOpen, HardDriveDownload, Plus } from "lucide-react";
import { formatSize, readinessText, usePacks } from "./usePacks.ts";
import { go, useTitle } from "./usePage.ts";

const secondary =
  "flex items-center gap-2 rounded-full border border-slate-200 px-4 py-2 text-sm text-slate-600 transition-colors duration-150 hover:border-(--accent) hover:text-(--accent) dark:border-slate-700 dark:text-slate-300";

// fjord://packs: collections of saved resources for one journey
export default function PacksPage() {
  const packs = usePacks();
  const bridge = window.electron?.packs;
  const [notice, setNotice] = useState("");
  useTitle("trip packs");

  async function create() {
    const pack = await bridge?.create?.({ name: "new trip" });
    if (pack) go(`fjord://packs/${pack.id}`);
  }

  async function sample() {
    const pack = await bridge?.createSample?.();
    if (pack) go(`fjord://packs/${pack.id}`);
  }

  async function openFile() {
    const result = await bridge?.importFile?.();
    if (!result) return;
    if (!result.ok) setNotice(result.error);
    else go(`fjord://packs/${result.pack.id}`);
  }

  return (
    <main className="flex flex-1 flex-col items-center gap-8 bg-white px-4 py-16 dark:bg-slate-900">
      <div className="flex flex-col items-center gap-2 text-center">
        <Backpack size={22} className="text-(--accent)" />
        <p className="text-lg text-slate-600 dark:text-slate-300">trip packs</p>
        <p className="max-w-md text-sm text-slate-500 dark:text-slate-400">everything for one journey in one place, ready without internet</p>
        <div className="flex flex-wrap justify-center gap-2 pt-2">
          <button type="button" onClick={create} className={secondary}>
            <Plus size={15} /> new pack
          </button>
          <button type="button" onClick={() => go("fjord://packs?save=tabs")} className={secondary}>
            <HardDriveDownload size={15} /> save open tabs
          </button>
          <button type="button" onClick={openFile} className={secondary}>
            <FolderOpen size={15} /> open a pack file
          </button>
        </div>
        {notice && <p className="text-sm text-red-500">{notice}</p>}
      </div>

      {packs === null ? null : packs.length === 0 ? (
        <div className="flex max-w-sm flex-col items-center gap-3 text-center text-sm text-slate-500 dark:text-slate-400">
          <p>no packs yet. make one for your next trip, or open the websites you need in tabs and save them together.</p>
          <button type="button" onClick={sample} className="text-(--accent) hover:underline">
            try a sample trip first
          </button>
        </div>
      ) : (
        <ul className="w-full max-w-2xl space-y-1">
          {packs.map((pack) => (
            <li key={pack.id}>
              <button
                type="button"
                onClick={() => go(`fjord://packs/${pack.id}`)}
                className="flex w-full items-center gap-4 rounded-2xl px-3 py-3 text-left transition-colors duration-150 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {pack.cover ? (
                  <img src={`fjord://offline/image/${pack.cover}`} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" />
                ) : (
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-(--accent)/10 text-(--accent)">
                    <Backpack size={18} />
                  </span>
                )}
                <span className="min-w-0">
                  <span className="block truncate text-lg text-(--accent)">
                    {pack.name}
                    {pack.sample && <span className="ml-2 text-sm text-slate-400">sample</span>}
                  </span>
                  <span className="flex flex-wrap gap-x-3 text-sm text-slate-500 dark:text-slate-400">
                    <span>{pack.total === 1 ? "1 resource" : `${pack.total} resources`}</span>
                    <span>{formatSize(pack.size)}</span>
                    <span className={pack.readiness === "partial" ? "text-amber-600 dark:text-amber-400" : ""}>{readinessText(pack)}</span>
                  </span>
                </span>
              </button>
            </li>
          ))}
          {!packs.some((p) => p.sample) && (
            <li className="pt-4 text-center">
              <button type="button" onClick={sample} className="text-sm text-slate-400 hover:text-(--accent)">
                try the sample trip
              </button>
            </li>
          )}
        </ul>
      )}
    </main>
  );
}
