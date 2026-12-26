// fjord:// — Fjord Ranger's own pages (like chrome://). Serves the same React bundle as the window;
// the router in src/main.tsx shows the page that matches the address.
//   dev:  forwards to the Vite dev server (ELECTRON_START_URL)
//   prod: serves files from dist/, never outside it

const { protocol, net, webContents } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");

const SCHEME = "fjord";
const PAGES = ["home", "search", "history", "offline", "settings", "bookmarks", "downloads", "packs", "maps", "atlas", "about", "suggestions"];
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

    // pack covers: fjord://offline/image/<library image id> (only images, only for fjord pages)
    const image = url.hostname === "offline" && url.pathname.match(/^\/image\/([0-9a-f-]{36})$/i);
    if (image) {
      if (request.referrer && !request.referrer.startsWith("fjord://")) return notFound();
      const lib = require("./library.cjs");
      const item = lib.get(image[1]);
      const file = item?.kind === "image" ? lib.filePath(item.id) : null;
      if (!file || !fs.existsSync(file)) return notFound();
      return net.fetch(pathToFileURL(file).href);
    }

    // offline map tiles: fjord://offline/tiles/<map id>/<z>/<x>/<y>, read from the user's mbtiles file
    // (also as /offline/tiles/… on any fjord page's own host, so the map view loads them same-origin)
    const tile =
      (url.hostname === "offline" && url.pathname.match(/^\/tiles\/([0-9a-f-]{36})\/(\d{1,2})\/(\d+)\/(\d+)$/i)) ||
      url.pathname.match(/^\/offline\/tiles\/([0-9a-f-]{36})\/(\d{1,2})\/(\d+)\/(\d+)$/i);
    if (tile) {
      // only fjord pages may load a user's map tiles, never a website
      if (request.referrer && !request.referrer.startsWith("fjord://")) return notFound();
      try {
        const data = require("./library.cjs").readTile(tile[1], Number(tile[2]), Number(tile[3]), Number(tile[4]));
        if (!data) return new Response(null, { status: 404 });
        const type = data[0] === 0x89 ? "image/png" : data.subarray(0, 4).toString("latin1") === "RIFF" ? "image/webp" : "image/jpeg";
        return new Response(data, { headers: { "content-type": type, "cache-control": "max-age=3600" } });
      } catch {
        return new Response(null, { status: 404 });
      }
    }

    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      return notFound();
    }

    // a page (fjord://packs/<id>, fjord://offline/<id>, …) is the app itself; files have an extension
    const isPage = pathname === "/" || (!/\.[a-z0-9]+$/i.test(pathname) && !/^\/(@|src\/|node_modules\/)/.test(pathname));

    if (devServerUrl) {
      // every page is index.html; everything else (/src/…, /@vite/…, /node_modules/…) is a vite module
      const target = isPage ? "/" : `${pathname}${url.search}`;
      try {
        return await net.fetch(new URL(target, devServerUrl).href);
      } catch {
        return new Response("vite dev server is not running", { status: 502 });
      }
    }

    const file = isPage ? path.join(DIST, "index.html") : path.resolve(DIST, `.${pathname}`);
    // block path traversal: only files inside dist/
    if (file !== path.join(DIST, "index.html") && !file.startsWith(DIST + path.sep)) return notFound();
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return notFound();
    return net.fetch(pathToFileURL(file).href);
  };
}

let handler = null;
const handled = new WeakSet();

/**
 * may this request for a fjord:// file go ahead? the handler itself can't tell who asks (no origin,
 * no referrer reach it), so this looks at the page that asks: only fjord pages may load fjord files.
 * a website's fetch, image, script, frame or worker gets nothing. opening a fjord page in a tab is a
 * navigation, which the tabs decide on
 */
function fjordRequestAllowed(details) {
  if (details.resourceType === "mainFrame") return true;
  let from = "";
  try {
    from = details.frame?.top?.url ?? details.frame?.url ?? "";
  } catch {}
  if (!from && details.webContentsId) {
    const wc = webContents.fromId(details.webContentsId);
    from = wc && !wc.isDestroyed() ? wc.getURL() : "";
  }
  return !from || /^fjord:\/\//i.test(from);
}

/** custom protocols are per session: call this for every session a tab (or the overlay) can use */
function serveFjordOn(ses, devServerUrl) {
  if (handled.has(ses)) return;
  handler ??= createHandler(devServerUrl);
  if (!ses.protocol.isProtocolHandled(SCHEME)) ses.protocol.handle(SCHEME, handler);
  ses.webRequest.onBeforeRequest({ urls: [`${SCHEME}://*/*`] }, (details, callback) => callback({ cancel: !fjordRequestAllowed(details) }));
  handled.add(ses);
}

const FJORD_URL = new RegExp(`^fjord://(${PAGES.join("|")})(?=$|[/?#])`, "i");
const isFjordUrl = (value) => FJORD_URL.test(String(value));

module.exports = { registerFjordScheme, serveFjordOn, isFjordUrl, fjordRequestAllowed, PAGES };
