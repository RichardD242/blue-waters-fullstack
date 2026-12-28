// The reading view's text: finds the article in a saved page and turns it into plain blocks.
// The saved html is parsed into a document nothing runs or loads in, and only words, links and
// picture addresses are taken out of it. The same page always gives the same result.
// It works on ordinary articles; pages built from tables, tiles or scripts often have none.

export type Inline = { text: string; bold?: boolean; italic?: boolean; href?: string };
export type Block =
  | { type: "heading"; level: 2 | 3; text: string }
  | { type: "text"; inline: Inline[] }
  | { type: "quote"; inline: Inline[] }
  | { type: "list"; ordered: boolean; items: Inline[][] }
  | { type: "code"; text: string }
  | { type: "image"; src: string; alt: string; caption: string }
  | { type: "table"; rows: string[][] };

export interface Article {
  title: string;
  byline: string;
  blocks: Block[];
  words: number;
}

const MIN_WORDS = 80;
const MAX_BLOCKS = 3000;
const MAX_IMAGES = 40;
const DROP = "script,style,noscript,template,iframe,object,embed,form,button,input,select,textarea,nav,aside,footer,dialog,svg,canvas,video,audio,[hidden],[aria-hidden='true'],[role='navigation'],[role='banner'],[role='contentinfo'],[role='complementary'],[role='dialog'],[role='search']";
const UNLIKELY = /(^|[\s_-])(comments?|disqus|sidebar|related|recommend\w*|share|sharing|social|cookie\w*|consent|newsletter|subscribe|promo\w*|advert\w*|sponsor\w*|breadcrumbs?|pagination|popup|modal|toc|navbox|mw-editsection|reference|reflist|catlinks|noprint)($|[\s_-])/i;
const LIKELY = /article|content|body|post|entry|story|text|main/i;

const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
/** a table cell's words, with a space where the page starts a new line or element */
function cellText(cell: Element) {
  const out: string[] = [];
  const walk = (el: Element) => {
    for (const n of el.childNodes) {
      if (n.nodeType === Node.TEXT_NODE) out.push(n.textContent ?? "");
      else if (n.nodeType === Node.ELEMENT_NODE) {
        const apart = !/^(A|B|I|EM|STRONG|SPAN|SUP|SUB|SMALL|ABBR|CODE)$/.test((n as Element).tagName.toUpperCase());
        if (apart) out.push(" ");
        walk(n as Element);
        if (apart) out.push(" ");
      }
    }
  };
  walk(cell);
  return clean(out.join(""));
}
const words = (s: string) => (s.match(/[\p{L}\p{N}]+/gu) ?? []).length;
const nameOf = (el: Element) => `${el.getAttribute("class") ?? ""} ${el.id}`;

function linkShare(el: Element) {
  const all = clean(el.textContent).length;
  if (!all) return 1;
  let inLinks = 0;
  for (const a of el.querySelectorAll("a")) inLinks += clean(a.textContent).length;
  return inLinks / all;
}

/** how much running text is under this element */
function proseLength(el: Element) {
  let sum = 0;
  for (const p of el.querySelectorAll("p,li,blockquote,pre")) {
    if (p.querySelector("p,li")) continue;
    const text = clean(p.textContent);
    if (text.length >= 25) sum += text.length * (1 - Math.min(1, linkShare(p)));
  }
  return sum;
}

function findArticle(doc: Document): Element | null {
  const scores = new Map<Element, number>();
  for (const p of doc.body.querySelectorAll("p,pre,blockquote,li")) {
    const text = clean(p.textContent);
    if (text.length < 25) continue;
    const score = (1 + (text.match(/[,;،、]/g)?.length ?? 0) + Math.min(3, text.length / 100)) * (1 - linkShare(p));
    let up: Element | null = p.parentElement;
    for (const share of [1, 0.5, 0.25]) {
      if (!up || up === doc.documentElement) break;
      scores.set(up, (scores.get(up) ?? 0) + score * share);
      up = up.parentElement;
    }
  }
  let best: Element | null = null;
  let top = 0;
  for (const [el, raw] of scores) {
    const score = raw * (1 - linkShare(el)) * (/^(ARTICLE|MAIN)$/.test(el.tagName) || LIKELY.test(nameOf(el)) ? 1.25 : 1);
    if (score > top) [best, top] = [el, score];
  }
  if (!best) return null;
  // sections of one article are often siblings: go up while that brings in clearly more running text
  let node: Element = best;
  let length = proseLength(node);
  for (let up = node.parentElement; up && up !== doc.documentElement; up = up.parentElement) {
    const more = proseLength(up);
    if (more >= length * 1.2 && linkShare(up) < 0.4) [node, length] = [up, more];
  }
  return node;
}

function absolute(href: string | null, base: string) {
  try {
    const u = new URL(href ?? "", base);
    return /^https?:$/.test(u.protocol) ? u.href : undefined;
  } catch {
    return undefined;
  }
}

function inlineOf(el: Node, base: string, style: Omit<Inline, "text"> = {}, out: Inline[] = []): Inline[] {
  for (const node of el.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent ?? "").replace(/\s+/g, " ");
      if (text) out.push({ ...style, text });
    } else if (node instanceof Element || node.nodeType === Node.ELEMENT_NODE) {
      const e = node as Element;
      const tag = e.tagName.toUpperCase();
      if (tag === "BR") out.push({ text: "\n" });
      else if (tag === "SUP" && e.querySelector("a[href^='#']")) continue; // footnote marks
      else if (/^(UL|OL|TABLE|FIGURE|IMG|PICTURE)$/.test(tag)) continue;
      else
        inlineOf(
          e,
          base,
          {
            ...style,
            ...(tag === "B" || tag === "STRONG" ? { bold: true } : {}),
            ...(tag === "I" || tag === "EM" ? { italic: true } : {}),
            ...(tag === "A" ? { href: absolute(e.getAttribute("href"), base) } : {}),
          },
          out,
        );
    }
  }
  return out;
}

/** without space at the ends, and null when there's nothing in it */
function trimmed(list: Inline[]): Inline[] | null {
  const out = list.map((i) => ({ ...i }));
  while (out.length && !out[0].text.trim()) out.shift();
  while (out.length && !out[out.length - 1].text.trim()) out.pop();
  if (!out.length) return null;
  out[0].text = out[0].text.trimStart();
  out[out.length - 1].text = out[out.length - 1].text.trimEnd();
  return out;
}

const plain = (list: Inline[]) => list.map((i) => i.text).join("");
const BLOCK = /^(ADDRESS|ARTICLE|BLOCKQUOTE|DD|DETAILS|DIV|DL|DT|FIGURE|H[1-6]|HEADER|HR|LI|MAIN|OL|P|PRE|SECTION|TABLE|UL|CENTER|TBODY|TR|TD)$/;

function blocksOf(root: Element, base: string, title: string) {
  const blocks: Block[] = [];
  let images = 0;
  let loose: Inline[] = []; // text that sits between blocks without a paragraph of its own
  const flush = () => {
    const inline = trimmed(loose);
    loose = [];
    if (inline) blocks.push({ type: "text", inline });
  };
  const image = (img: Element | null, caption = "") => {
    const src = img?.getAttribute("src") ?? "";
    const small = [img?.getAttribute("width"), img?.getAttribute("height")].some((v) => v && Number(v) > 0 && Number(v) < 80);
    if (!img || !src || small || images >= MAX_IMAGES) return;
    const address = /^(cid:|data:image\/)/i.test(src) ? src : absolute(src, base);
    if (!address) return;
    images++;
    blocks.push({ type: "image", src: address, alt: clean(img.getAttribute("alt")), caption });
  };
  const walk = (el: Element) => {
    for (const node of el.childNodes) {
      if (blocks.length >= MAX_BLOCKS) return;
      if (node.nodeType === Node.TEXT_NODE) {
        loose.push({ text: (node.textContent ?? "").replace(/\s+/g, " ") });
        continue;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      const e = node as Element;
      const tag = e.tagName.toUpperCase();
      if (tag === "IMG") {
        flush();
        image(e);
        continue;
      }
      if (!BLOCK.test(tag)) {
        // an inline element: its text, or the blocks and pictures some pages put inside one
        if (e.querySelector("p,div,ul,ol,img,table,h2,h3")) walk(e);
        else inlineOf(e, base, tag === "A" ? { href: absolute(e.getAttribute("href"), base) } : /^(B|STRONG)$/.test(tag) ? { bold: true } : /^(I|EM)$/.test(tag) ? { italic: true } : {}, loose);
        continue;
      }
      flush();
      if (/^H[1-6]$/.test(tag)) {
        const text = clean(e.textContent);
        if (text && text !== title) blocks.push({ type: "heading", level: tag === "H1" || tag === "H2" ? 2 : 3, text });
      } else if (tag === "P") {
        const inline = trimmed(inlineOf(e, base));
        if (inline) blocks.push({ type: "text", inline });
        for (const img of e.querySelectorAll("img")) image(img);
      } else if (tag === "UL" || tag === "OL") {
        const items = [...e.children]
          .filter((li) => li.tagName.toUpperCase() === "LI")
          .map((li) => {
            const own = trimmed(inlineOf(li, base)) ?? [];
            // a list inside a list becomes part of its entry
            const inner = [...li.querySelectorAll("li")].map((x) => clean(x.textContent)).filter(Boolean);
            return inner.length ? [...own, { text: `${own.length ? ": " : ""}${inner.join(", ")}` }] : own;
          })
          .filter((i) => i.length);
        if (items.length) blocks.push({ type: "list", ordered: tag === "OL", items });
      } else if (tag === "BLOCKQUOTE") {
        const inline = trimmed(inlineOf(e, base));
        if (inline) blocks.push({ type: "quote", inline });
      } else if (tag === "PRE") {
        const text = (e.textContent ?? "").replace(/\s+$/, "");
        if (text.trim()) blocks.push({ type: "code", text });
      } else if (tag === "FIGURE") {
        const caption = clean(e.querySelector("figcaption")?.textContent);
        if (e.querySelector("img")) image(e.querySelector("img"), caption);
        else walk(e);
      } else if (tag === "TABLE") {
        // timetables and price lists are often what a page was saved for; tables that only arrange a page aren't
        if (e.querySelector("table,p p,h2,ul")) walk(e);
        else {
          const rows = [...e.querySelectorAll("tr")].map((tr) => [...tr.children].map(cellText)).filter((r) => r.some(Boolean));
          if (rows.length && Math.max(...rows.map((r) => r.length)) > 1) blocks.push({ type: "table", rows: rows.slice(0, 300) });
          else for (const r of rows) blocks.push({ type: "text", inline: [{ text: r.join(" ") }] });
        }
      } else if (tag !== "HR") {
        walk(e);
        flush();
      }
    }
  };
  walk(root);
  flush();
  return blocks;
}

export const blockText = (b: Block): string =>
  b.type === "heading" || b.type === "code"
    ? b.text
    : b.type === "text" || b.type === "quote"
      ? plain(b.inline)
      : b.type === "list"
        ? b.items.map(plain).join(" ")
        : b.type === "table"
          ? b.rows.map((r) => r.join(" ")).join(" ")
          : "";

/** the article in a saved page, or null when it has none worth reading this way */
export function extractArticle(html: string, address: string, savedTitle: string): Article | null {
  const doc = new DOMParser().parseFromString(html, "text/html");
  if (!doc.body) return null;
  const meta = (name: string) => clean(doc.querySelector(`meta[property="${name}"],meta[name="${name}"]`)?.getAttribute("content"));
  const heading = clean(doc.querySelector("article h1, main h1, h1")?.textContent);
  const title = heading && words(heading) > 1 ? heading : meta("og:title") || heading || savedTitle;
  const byline = /^https?:/i.test(meta("author")) ? "" : meta("author").slice(0, 120);

  for (const el of doc.body.querySelectorAll(DROP)) el.remove();
  const whole = clean(doc.body.textContent).length;
  for (const el of [...doc.body.querySelectorAll("div,section,ul,ol,table,span,p")]) {
    // a class name is only a hint: something that holds most of the page is the page
    if (el.isConnected && UNLIKELY.test(nameOf(el)) && clean(el.textContent).length < whole * 0.4) el.remove();
  }
  const root = findArticle(doc);
  if (!root) return null;
  // a fact box stands beside the text on the page; here the text comes first
  for (const box of root.querySelectorAll("table.infobox")) if (!box.parentElement?.closest("table")) root.append(box);
  const blocks = blocksOf(root, address || "https://invalid.invalid/", title);
  const count = blocks.reduce((sum, b) => sum + words(blockText(b)), 0);
  return count >= MIN_WORDS ? { title, byline, blocks, words: count } : null;
}
