// Bookmarks in and out, in the "Netscape bookmark file" format every browser can import and export.

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" };
const decode = (s) => String(s).replace(/&(amp|lt|gt|quot|#39);/g, (_m, e) => ENTITIES[e]);
const encode = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** [{ title, url, folder }] from a bookmarks.html file (folders are kept as a simple name) */
function parse(html) {
  const out = [];
  const folders = [];
  const tokens = String(html).matchAll(/<H3[^>]*>([\s\S]*?)<\/H3>|<\/DL>|<A\s([^>]*)>([\s\S]*?)<\/A>/gi);
  for (const t of tokens) {
    if (t[1] !== undefined) folders.push(decode(t[1].replace(/<[^>]+>/g, "").trim()));
    else if (t[0].toUpperCase() === "</DL>") folders.pop();
    else {
      const href = t[2].match(/HREF="([^"]*)"/i)?.[1];
      if (!href || !/^https?:\/\//i.test(decode(href))) continue;
      out.push({ url: decode(href), title: decode(t[3].replace(/<[^>]+>/g, "").trim()) || decode(href), folder: folders[folders.length - 1] ?? "" });
    }
    if (out.length >= 10_000) break;
  }
  return out;
}

function serialize(bookmarks) {
  const byFolder = new Map();
  for (const b of bookmarks) {
    const key = b.folder ?? "";
    if (!byFolder.has(key)) byFolder.set(key, []);
    byFolder.get(key).push(b);
  }
  const line = (b) => `    <DT><A HREF="${encode(b.url)}" ADD_DATE="${Math.floor((b.addedAt ?? Date.now()) / 1000)}">${encode(b.title)}</A>`;
  const parts = [];
  for (const [folder, list] of byFolder) {
    if (!folder) parts.push(...list.map(line));
    else parts.push(`    <DT><H3>${encode(folder)}</H3>`, "    <DL><p>", ...list.map((b) => "  " + line(b)), "    </DL><p>");
  }
  return [
    "<!DOCTYPE NETSCAPE-Bookmark-file-1>",
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    "<TITLE>Bookmarks</TITLE>",
    "<H1>Bookmarks</H1>",
    "<DL><p>",
    ...parts,
    "</DL><p>",
    "",
  ].join("\n");
}

module.exports = { parse, serialize };
