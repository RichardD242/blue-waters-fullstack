// Text of a PDF for the local search index, read with Mozilla's pdf.js in a worker thread so a big
// file never blocks the browser. Everything happens on this computer; the PDF itself is never changed.
//
//   extract(file) -> { status: "indexed", text, pages } | { status: "scanned", pages }
//                  | { status: "protected" } | { status: "unreadable" }

const { Worker, isMainThread, parentPort, workerData } = require("node:worker_threads");
const { pathToFileURL } = require("node:url");
const fs = require("node:fs");
const path = require("node:path");

const MAX_PAGES = 1000;
const MAX_CHARS = 2_000_000;
const TIMEOUT_MS = 60_000;

// in the installed app this file and pdf.js are unpacked next to app.asar (see "asarUnpack")
const unpacked = (file) => file.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);

if (!isMainThread && workerData?.pdfText) {
  (async () => {
    try {
      const pdfjsPath = unpacked(require.resolve("pdfjs-dist/legacy/build/pdf.mjs"));
      const pdfjs = await import(pathToFileURL(pdfjsPath).href);
      const data = new Uint8Array(fs.readFileSync(workerData.file));
      const task = pdfjs.getDocument({
        data,
        isEvalSupported: false, // no code from the file is ever run
        disableFontFace: true,
        useSystemFonts: false,
        verbosity: 0,
        standardFontDataUrl: pathToFileURL(path.join(path.dirname(pdfjsPath), "..", "..", "standard_fonts") + path.sep).href,
      });
      const doc = await task.promise;
      const parts = [];
      let length = 0;
      const pages = Math.min(doc.numPages, MAX_PAGES);
      for (let n = 1; n <= pages && length < MAX_CHARS; n++) {
        const page = await doc.getPage(n);
        const content = await page.getTextContent();
        const text = content.items
          .map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : " ") : ""))
          .join("")
          .replace(/[ \t]+/g, " ")
          .trim();
        if (text) {
          parts.push(text);
          length += text.length;
        }
        page.cleanup();
      }
      await task.destroy();
      const text = parts.join("\n\n").slice(0, MAX_CHARS);
      // scanned pages are pictures: almost no letters per page
      const letters = (text.match(/\p{L}/gu) ?? []).length;
      if (letters < Math.max(20, pages * 10)) parentPort.postMessage({ status: "scanned", pages: doc.numPages });
      else parentPort.postMessage({ status: "indexed", text, pages: doc.numPages });
    } catch (error) {
      parentPort.postMessage({ status: error?.name === "PasswordException" ? "protected" : "unreadable" });
    }
  })();
}

function extract(file) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (result) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      worker.terminate().catch(() => {});
      resolve(result);
    };
    const worker = new Worker(unpacked(__filename), { workerData: { pdfText: true, file } });
    const timer = setTimeout(() => finish({ status: "unreadable" }), TIMEOUT_MS);
    worker.once("message", finish);
    worker.once("error", () => finish({ status: "unreadable" }));
    worker.once("exit", () => finish({ status: "unreadable" }));
  });
}

module.exports = { extract };
