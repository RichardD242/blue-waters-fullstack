import { useEffect, useState } from "react";
import { useTitle } from "./usePage.ts";

// the photograph lives at public/fjordranger/about-hike.webp (kept out of git, see .gitignore).
// until it's there, an empty frame of the same size holds its place.
const PHOTO = "./fjordranger/about-hike.webp";

// fjord://about
export default function AboutPage() {
  const [version, setVersion] = useState("");
  const [photo, setPhoto] = useState<"loading" | "ok" | "missing">("loading");
  useTitle("about");

  useEffect(() => {
    window.electron?.page?.info().then((info) => setVersion(info.version ?? ""));
  }, []);

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-white px-4 py-10 dark:bg-slate-900">
      <div className="relative aspect-video w-full max-w-6xl overflow-hidden rounded-2xl bg-slate-100 dark:bg-slate-800" style={{ maxHeight: "74vh" }}>
        {photo !== "missing" && (
          <img
            src={PHOTO}
            alt=""
            onLoad={() => setPhoto("ok")}
            onError={() => setPhoto("missing")}
            className={`h-full w-full object-cover transition-opacity duration-300 ${photo === "ok" ? "opacity-100" : "opacity-0"}`}
          />
        )}
      </div>
      <div className="flex flex-col items-center gap-1 text-center">
        <p className="text-sm text-slate-600 dark:text-slate-300">made by richard daubner</p>
        <p className="text-xs text-slate-400 dark:text-slate-500">Arcteryx of Browsers</p>
        {version && <p className="pt-2 text-xs tabular-nums text-slate-400 dark:text-slate-500">{version}</p>}
      </div>
    </main>
  );
}
