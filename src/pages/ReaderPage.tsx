import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { AArrowDown, AArrowUp, ArrowLeft, Check, NotebookPen, WifiOff, X } from "lucide-react";
import type { LibraryItem, TripPack } from "../browser/types.ts";
import { useAppState } from "../fjordranger/appState.ts";
import { blockText, extractArticle } from "./reader/extract.ts";
import type { Article, Block, Inline } from "./reader/extract.ts";
import { go, usePageInfo, useTitle } from "./usePage.ts";
import { field, hostOf, muted, primary, ring, secondary, shortDate, textButton } from "./ui.ts";

const SIZES = [16, 18, 20, 23, 27];
const MIN_PASSAGE = 3;
const squash = (s: string) => s.replace(/\s+/g, " ").trim();

// fjord://offline/<id> for a saved page: its article in calm, plain type. the saved page itself
// stays as it was and is one click away. marked text can be kept as a note
export default function ReaderPage({ item }: { item: LibraryItem }) {
  const library = window.electron?.library;
  const app = useAppState();
  const info = usePageInfo();
  const [article, setArticle] = useState<Article | null | undefined>(undefined);
  const [notes, setNotes] = useState<LibraryItem[]>([]);
  const [packs, setPacks] = useState<TripPack[]>([]);
  const [marked, setMarked] = useState<{ text: string; x: number; y: number } | null>(null);
  const [kept, setKept] = useState<LibraryItem | null>(null);
  const [addedTo, setAddedTo] = useState<TripPack | null>(null);
  const text = useRef<HTMLElement>(null);
  useTitle(item.title);
  const size = Math.min(Math.max(app.readingSize ?? 1, 0), SIZES.length - 1);
  // private tabs and private mode leave nothing behind, so nothing is kept from them either
  const canKeep = !info.private && !info.military;

  useEffect(() => {
    library?.article(item.id).then((page) => setArticle(page ? extractArticle(page.html, item.sourceUrl, item.title) : null)).catch(() => setArticle(null));
  }, [item.id]);

  useEffect(() => {
    const load = () => {
      library?.list().then((all) => setNotes(all.filter((i) => i.kind === "note" && i.meta?.quote && i.meta.fromItem === item.id)));
      window.electron?.packs?.list?.().then(setPacks);
    };
    load();
    return library?.onChanged((change) => (change.kind === "library" || change.kind === "packs") && load());
  }, [item.id]);

  // marked text gets a small button next to it (mouse or keyboard)
  useEffect(() => {
    if (!article || !canKeep) return;
    const look = () => {
      const selection = window.getSelection();
      const passage = selection?.toString().trim() ?? "";
      if (!selection || passage.length < MIN_PASSAGE || selection.rangeCount === 0 || !text.current?.contains(selection.getRangeAt(0).commonAncestorContainer)) {
        setMarked(null);
        return;
      }
      const box = selection.getRangeAt(0).getBoundingClientRect();
      const x = Math.min(Math.max(box.left + box.width / 2, 90), window.innerWidth - 90);
      setMarked({ text: passage, x: x + window.scrollX, y: (box.bottom > window.innerHeight - 60 ? box.top - 48 : box.bottom + 8) + window.scrollY });
    };
    document.addEventListener("mouseup", look);
    document.addEventListener("keyup", look);
    const gone = () => window.getSelection()?.isCollapsed && setMarked(null);
    document.addEventListener("selectionchange", gone);
    return () => {
      document.removeEventListener("mouseup", look);
      document.removeEventListener("keyup", look);
      document.removeEventListener("selectionchange", gone);
    };
  }, [article, canKeep]);

  async function keep() {
    if (!marked) return;
    const note = await library?.highlight(item.id, marked.text);
    if (!note) return;
    window.getSelection()?.removeAllRanges();
    setMarked(null);
    setAddedTo(null);
    setKept(note);
  }

  const quotes = useMemo(() => notes.flatMap((n) => String(n.meta!.quote).split("\n")).map(squash).filter((q) => q.length >= MIN_PASSAGE), [notes]);
  const saveSize = (next: number) => window.electron?.app.set({ readingSize: next });
  const inPacks = packs.filter((p) => p.items.includes(item.id));

  if (article === undefined) return <p className={`flex-1 py-24 text-center text-sm ${muted}`}>opening the saved page</p>;
  if (article === null) {
    return (
      <main className={`flex flex-1 flex-col items-center gap-4 px-4 py-24 text-center ${muted}`}>
        <h1 className="font-serif text-3xl text-slate-800 dark:text-slate-100">this page doesn't read as an article</h1>
        <p className="max-w-md text-sm">there's no longer text in it that could be shown on its own. the saved page has everything.</p>
        <button type="button" onClick={() => library?.open(item.id)} className={primary}>
          open the saved page
        </button>
      </main>
    );
  }

  return (
    <main className="flex flex-1 flex-col items-center bg-white px-6 pb-24 pt-8 dark:bg-slate-900">
      <div className={`flex w-full max-w-[42rem] flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm ${muted}`}>
        <button type="button" onClick={() => library?.open(item.id)} className={`flex items-center gap-2 rounded hover:text-(--accent) ${ring}`}>
          <ArrowLeft size={14} /> the saved page
        </button>
        <span className="flex items-center gap-1">
          <button type="button" aria-label="smaller text" title="smaller text" disabled={size === 0} onClick={() => saveSize(size - 1)} className={`rounded-full p-2 hover:text-(--accent) disabled:opacity-30 ${ring}`}>
            <AArrowDown size={18} />
          </button>
          <button type="button" aria-label="larger text" title="larger text" disabled={size === SIZES.length - 1} onClick={() => saveSize(size + 1)} className={`rounded-full p-2 hover:text-(--accent) disabled:opacity-30 ${ring}`}>
            <AArrowUp size={18} />
          </button>
        </span>
      </div>

      <article ref={text} lang="" className="w-full max-w-[42rem] pt-8 font-serif text-slate-800 [overflow-wrap:anywhere] dark:text-slate-200" style={{ fontSize: SIZES[size], lineHeight: 1.65 }}>
        <h1 className="text-[1.9em] leading-[1.2] text-slate-900 dark:text-slate-100">{article.title}</h1>
        <p className={`flex flex-wrap gap-x-4 pb-4 pt-3 font-sans text-sm ${muted}`}>
          {article.byline && <span>{article.byline}</span>}
          {item.sourceUrl && <span>{hostOf(item.sourceUrl)}</span>}
          <span className="flex items-center gap-1.5">
            <WifiOff size={13} /> saved {shortDate(item.updatedAt ?? item.savedAt)}
          </span>
        </p>
        {article.blocks.map((block, i) => (
          <BlockView key={i} block={block} id={item.id} quotes={quotes} />
        ))}
      </article>

      <footer className={`mt-10 flex w-full max-w-[42rem] flex-col gap-3 border-t border-slate-100 pt-5 text-sm dark:border-slate-800 ${muted}`}>
        {notes.length > 0 && (
          <div>
            <h2 className="pb-1 font-medium">kept from this page</h2>
            <ul className="space-y-1">
              {notes.map((n) => (
                <li key={n.id}>
                  <button type="button" onClick={() => go(`fjord://offline/${n.id}`)} className={`${textButton} text-left`}>
                    {n.title}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p>
          the reading view picks out the main text and can miss things.{" "}
          <button type="button" onClick={() => library?.open(item.id)} className={textButton}>
            see the whole saved page
          </button>
        </p>
      </footer>

      {marked && (
        <button
          type="button"
          // the marked text stays marked while the button is pressed
          onMouseDown={(event) => event.preventDefault()}
          onClick={keep}
          style={{ left: marked.x, top: marked.y }}
          className="absolute z-20 flex -translate-x-1/2 items-center gap-2 rounded-full bg-(--accent) px-4 py-2 text-sm text-(--accent-contrast) shadow-lg hover:bg-(--accent-hover)"
        >
          <NotebookPen size={15} /> keep passage
        </button>
      )}

      {kept && (
        <div role="status" className="fixed bottom-5 left-1/2 z-20 flex w-max max-w-[calc(100%-2rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-3 rounded-3xl border border-slate-200 bg-white px-5 py-3 text-sm text-slate-600 shadow-lg dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
          <Check size={15} className="shrink-0" />
          {addedTo ? (
            <>
              <span>kept in {addedTo.name}</span>
              <button type="button" onClick={() => go(`fjord://packs/${addedTo.id}`)} className={textButton}>
                open trip pack
              </button>
            </>
          ) : (
            <>
              <span>passage kept in the library</span>
              {packs.length > 0 && (
                <select
                  aria-label="add to a trip pack"
                  value=""
                  onChange={async (event) => {
                    const pack = await window.electron?.packs?.addItems?.(event.target.value, [kept.id]);
                    if (pack) setAddedTo(pack);
                  }}
                  className={`${field} max-w-56 py-1`}
                >
                  <option value="">add to a trip pack</option>
                  {[...inPacks, ...packs.filter((p) => !inPacks.includes(p))].map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}
              <button type="button" onClick={() => go(`fjord://offline/${kept.id}`)} className={`${secondary} py-1`}>
                open the note
              </button>
            </>
          )}
          <button type="button" aria-label="close" onClick={() => setKept(null)} className={`rounded-full p-1 hover:text-(--accent) ${ring}`}>
            <X size={14} />
          </button>
        </div>
      )}
    </main>
  );
}

function BlockView({ block, id, quotes }: { block: Block; id: string; quotes: string[] }) {
  switch (block.type) {
    case "heading":
      return block.level === 2 ? <h2 className="pb-1 pt-7 text-[1.35em] leading-snug text-slate-900 dark:text-slate-100">{block.text}</h2> : <h3 className="pb-1 pt-5 text-[1.12em] font-bold leading-snug">{block.text}</h3>;
    case "text":
      return (
        <p className="whitespace-pre-line py-2.5">
          <Words inline={block.inline} quotes={quotes} />
        </p>
      );
    case "quote":
      return (
        <blockquote className="my-3 whitespace-pre-line border-l-2 border-(--accent) py-1 pl-5 italic">
          <Words inline={block.inline} quotes={quotes} />
        </blockquote>
      );
    case "list": {
      const items = block.items.map((item, i) => (
        <li key={i} className="py-0.5 pl-1">
          <Words inline={item} quotes={quotes} />
        </li>
      ));
      return block.ordered ? <ol className="list-decimal py-2 pl-7">{items}</ol> : <ul className="list-disc py-2 pl-7">{items}</ul>;
    }
    case "code":
      return <pre className="my-3 overflow-x-auto rounded-2xl bg-slate-50 p-4 font-mono text-[0.8em] dark:bg-slate-800">{block.text}</pre>;
    case "image":
      return <Picture id={id} block={block} />;
    case "table":
      return (
        <div className="my-4 overflow-x-auto" tabIndex={0} role="group" aria-label="table">
          <table className="w-full border-collapse font-sans text-[0.82em] leading-snug">
            <tbody>
              {block.rows.map((row, i) => (
                <tr key={i} className="border-b border-slate-200 dark:border-slate-700">
                  {row.map((cell, j) => (
                    <td key={j} className={`px-2 py-2 align-top ${i === 0 ? "font-medium" : ""}`}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

/** a picture out of the saved file; nothing when the page didn't have it when it was saved */
function Picture({ id, block }: { id: string; block: Extract<Block, { type: "image" }> }) {
  const [src, setSrc] = useState(block.src.startsWith("data:") ? block.src : "");
  useEffect(() => {
    if (block.src.startsWith("data:")) return;
    let url = "";
    let live = true;
    window.electron?.library
      ?.articleImage(id, block.src)
      .then((image) => {
        if (!image || !live) return;
        url = URL.createObjectURL(new Blob([new Uint8Array(image.bytes)], { type: image.type }));
        setSrc(url);
      })
      .catch(() => {});
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, block.src]);
  if (!src) return null;
  return (
    <figure className="my-5">
      <img src={src} alt={block.alt} className="max-h-[70vh] max-w-full rounded-2xl" />
      {block.caption && <figcaption className={`pt-2 font-sans text-sm ${muted}`}>{block.caption}</figcaption>}
    </figure>
  );
}

/** text with its links, and with kept passages marked */
function Words({ inline, quotes }: { inline: Inline[]; quotes: string[] }) {
  const whole = blockText({ type: "text", inline });
  // where kept passages are in this block's text, spaces counted once
  const ranges = quotes.flatMap((q) => {
    const pattern = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+");
    const m = whole.match(new RegExp(pattern));
    if (m) return [[m.index!, m.index! + m[0].length]];
    // a passage that starts or ends in the block before or after
    return squash(whole).length > 20 && q.includes(squash(whole)) ? [[0, whole.length]] : [];
  });
  let at = 0;
  return inline.map((part, i) => {
    const from = at;
    at += part.text.length;
    const cuts = [...new Set([from, at, ...ranges.flat().filter((n) => n > from && n < at)])].sort((a, b) => a - b);
    const content = cuts.slice(0, -1).map((start, j) => {
      const piece = whole.slice(start, cuts[j + 1]);
      return ranges.some(([a, b]) => start >= a && start < b) ? (
        <mark key={j} className="rounded-sm bg-(--accent)/15 text-inherit">
          {piece}
        </mark>
      ) : (
        <Fragment key={j}>{piece}</Fragment>
      );
    });
    const style = `${part.bold ? "font-bold" : ""} ${part.italic ? "italic" : ""}`;
    if (part.href)
      return (
        <a key={i} href={part.href} className={`${style} underline decoration-slate-300 underline-offset-4 hover:decoration-(--accent) dark:decoration-slate-600`}>
          {content}
        </a>
      );
    return part.bold || part.italic ? (
      <span key={i} className={style}>
        {content}
      </span>
    ) : (
      <Fragment key={i}>{content}</Fragment>
    );
  });
}
