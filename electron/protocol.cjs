// fjord:// — Fjord Ranger's own pages (like chrome://). Serves the same React bundle as the window;
// the router in src/main.tsx shows the page that matches the address.
//   dev:  forwards to the Vite dev server (ELECTRON_START_URL)
//   prod: serves files from dist/, never outside it

const { protocol, net } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");

const SCHEME = "fjord";
const PAGES = ["home", "search", "history", "offline", "settings", "bookmarks", "downloads", "packs", "suggestions"];
const DIST = path.resolve(__dirname, "..", "dist");

/** must run before app "ready" */
function registerFjordScheme() {
  protocol.registerSchemesAsPrivileged([
    { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
  ]);
}

function notFound() {
  return new Response("not found", { status: 404, headers: { "content-type": "text/plain" } });
}

function createHandler(devServerUrl) {
  return async (request) => {
    let url;
    try {
      url = new URL(request.url);
    } catch {
      return notFound();
    }
    if (!PAGES.includes(url.hostname)) return notFound();

    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      return notFound();
    }

    if (devServerUrl) {
      // every page is index.html; everything else (/src/…, /@vite/…, /node_modules/…) is a vite module
      const target = pathname === "/" ? "/" : `${pathname}${url.search}`;
      try {
        return await net.fetch(new URL(target, devServerUrl).href);
      } catch {
        return new Response("vite dev server is not running", { status: 502 });
      }
    }

    const file = pathname === "/" ? path.join(DIST, "index.html") : path.resolve(DIST, `.${pathname}`);
    // block path traversal: only files inside dist/
    if (file !== path.join(DIST, "index.html") && !file.startsWith(DIST + path.sep)) return notFound();
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return notFound();
    return net.fetch(pathToFileURL(file).href);
  };
}

let handler = null;
const handled = new WeakSet();

/** custom protocols are per session: call this for every session a tab (or the overlay) can use */
function serveFjordOn(ses, devServerUrl) {
  if (handled.has(ses)) return;
  handler ??= createHandler(devServerUrl);
  if (!ses.protocol.isProtocolHandled(SCHEME)) ses.protocol.handle(SCHEME, handler);
  handled.add(ses);
}

const FJORD_URL = new RegExp(`^fjord://(${PAGES.join("|")})(?=$|[/?#])`, "i");
const isFjordUrl = (value) => FJORD_URL.test(String(value));

module.exports = { registerFjordScheme, serveFjordOn, isFjordUrl, PAGES };
