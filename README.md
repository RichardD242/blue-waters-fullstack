<p align="center">
  <img src="public/fjordranger/logo.png" alt="fjord ranger logo" height="140">
  <img src="public/fjordranger/banner.png" alt="fjord ranger banner" height="140">
</p>

# fjord ranger

a calm personal desktop browser with two environments, a private mode and an offline workspace. it works right after installing: no account, no api key, no docker, no server to run. everything it keeps stays on your computer.

## getting started

1. the welcome screen greets you with **fjord ranger**, click "begin your journey here"
2. tell it your name (or skip)
3. pick your environment, blue waters or white highlands
4. browse. switch environment or mode any time from the menu at the right end of the toolbar

## environments

![blue waters banner](public/bluewaters/banner.png)

### blue waters, coastal environment

the original fjord ranger environment, in blue

![white highlands banner](public/whitehighlands/banner.png)

### white highlands, alpine environment

the same browser in graphite and charcoal with its own logo

an environment is your own browsing space: its own tabs, bookmarks, history and website logins (each environment has its own chromium session, so being logged in somewhere in blue waters doesn't log you in in white highlands).

## modes

a mode changes how the browser behaves. it works in either environment and gives the browser its own look while it's on.

| mode | what it does |
|---|---|
| standard | a regular browser in your environment's design |
| private | nothing kept on this computer after you leave |
| offroad | offline work: save pages, documents, routes and maps, and use them without internet |

![private mode](public/modes/military-banner.png)
### private mode

- no history, no saved tabs, no bookmarks
- websites run in a separate in-memory session; its cookies, cache and site data are wiped when you leave private mode or close the app
- every site gets "do not track" and global privacy control, and all permission requests (camera, microphone, location, notifications) are denied
- honestly: private mode keeps your activity off this computer. websites, your network and your search engine can still see what you do online. downloads you start are saved like normal files

(private mode was called military mode before; existing settings keep working.)

![offroad mode](public/modes/offroad-banner.png)
### offroad mode

- typing a search looks on this device first; choose "web" to search online
- a save button next to the address bar keeps the page you're on, or puts it straight into a trip pack
- your trip packs are on the home page, ready to open

## search: fjord hybrid search

one search box everywhere (address bar, home page, history, the local results page). what you type decides what happens:

- **a website address** opens the website
- **anything else searches the web** on your search engine's own website, as a normal page in the tab: google by default, or brave search, duckduckgo, or any https search address you set in settings, search. fjord ranger doesn't change those pages, scrape them or use their apis. if a provider shows an error or a verification check, you see exactly that and decide what to do
- **on this device**: fjord ranger's own search at `fjord://search?q=…`. it searches everything saved on this computer (saved pages and their text, pdfs and documents, notes, routes, maps, trip packs, bookmarks, history and pages you visited) and works without internet. in offroad mode or when you're offline, searches go here first

the local search is a real full-text index (sqlite fts5, built into electron, nothing to install) stored in `<userData>/fjord-index.sqlite`. it's only an index: it's rebuilt from your data in the background and never replaces it. it marks what is really available offline and what only links to the web. private mode and private tabs are never indexed.

suggestions while typing come only from this computer: open tabs, bookmarks, history, visited pages and saved resources. nothing you type is sent anywhere until you press enter.

## offline library and trip packs

**offline library** (`fjord://offline`)

- save the page you're on (a chromium mhtml snapshot plus its readable text), save pdfs as real files, add pdfs, text and markdown files, html, images, gpx routes and mbtiles maps from your computer, and write notes
- search inside everything, filter by type, sort, rename, tag, delete (with a confirm step), update a saved copy from the web when you're online
- each item shows its type, source, size, date and whether the file is really there. a saved copy says so when you open it, with the original address
- saved pages are snapshots: videos, live content and anything behind a login may not work offline. text inside pdfs isn't searchable yet (pdfs are found by their title and source)

**trip packs** (`fjord://packs`)

- a pack collects the resources for one journey: maps and routes, documents, web pages, notes, images, plus a checklist and your notes
- packs point to library items instead of copying them. removing something from a pack keeps the file; deleting a file from the library takes it out of every pack
- readiness comes from the files actually on disk: "ready offline" or "2 of 3 available offline"
- share a pack as one `.fjordpack` file (a versioned manifest with the resources inside, compressed). opening one checks the format, size limits and file types and never uses file names or paths from inside the file
- an optional sample pack shows how it looks; its route is made up and labelled as a sample

**routes and maps**

- gpx routes show their distance, waypoints and line. if an mbtiles map in your library covers the area, the route is drawn on it; if not, you see the route alone and a note saying there's no map for this area
- mbtiles maps (raster, png or jpg tiles) open with pan and zoom and show their attribution. tiles come only from your own file; fjord ranger never downloads map tiles (openstreetmap's tile servers don't allow bulk downloading). use maps you made yourself or whose license allows offline use
- routes and maps are for planning and reference, not for emergency navigation

## everyday browsing

- every tab is a real chromium page that stays alive in the background: switching tabs never reloads
- back, forward, reload (stop while loading), tab icons and titles, loading spinner, middle-click closes, tabs shrink before they scroll
- links that open a new window open a new tab; mailto and tel links go to your system apps
- a bookmark star for the current page; `fjord://bookmarks` with folders, rename, remove, import and export (the bookmarks.html format every browser uses)
- `fjord://history` with past searches and pages you visited
- downloads go to your downloads folder through chromium; `fjord://downloads` shows progress, cancel, open and show in folder
- a clear error screen when a page can't load (the real address stays in the address bar) and a crash screen with reload
- the menu at the right of the toolbar: environment, mode, bookmarks, history, downloads, offline library, trip packs, reopen closed tab, settings

### keyboard

ctrl/cmd + t new tab, + shift + t reopen closed tab, + w close, + l address bar, + r or f5 reload, alt + left / right back and forward, ctrl + tab / ctrl + shift + tab switch tabs, ctrl + 1 to 9 jump to a tab. they also work while a website has focus

### settings

appearance, search engine, passcode lock, profile (environment, name), clear all data, mode. the passcode locks the interface after 30 minutes and hides every page; it doesn't encrypt your files.

## privacy

- no accounts, no telemetry
- your data stays on this computer: `<userData>/app.json`, per-environment `tabs.json`, `history.json`, `visits.json` and `bookmarks.json`, `library/`, `packs.json` and the search index
- online search talks to the search engine you picked, like in any browser
- fjord ranger doesn't make you anonymous and doesn't promise that nothing can ever be traced

## architecture

fjord ranger is built the way chromium-based browsers are:

- **the main process owns the tabs** (`electron/tabs.cjs`): every tab is a `WebContentsView`; only the active one is attached to the window
- **the window only draws the browser chrome** (tab bar, toolbar) and the full-window screens (lock, welcome, name, environment picker). while one of those shows, no page is visible
- **fjord ranger's own pages are real pages at `fjord://` addresses** (`electron/protocol.cjs`): home, search, history, bookmarks, downloads, offline, packs, settings. dropdowns and the menu are drawn in a small overlay page above the website
- **two preloads**: `preload-ui.cjs` for the window, `preload-fjord.cjs` for fjord pages (it exposes nothing on websites). websites run sandboxed with no node access, can't open `fjord://` pages, and every ipc channel checks who is asking
- **data in the main process**: `store.cjs` (app state, history, visits, bookmarks), `library.cjs`, `packs.cjs`, `localindex.cjs` (fts5), `search/` (providers and the hybrid dispatch), `downloads.cjs`

## project structure

```
src/
├── main.tsx                  entry: the window ui, or the fjord:// page for this address
├── fjordranger/              welcome area, environments, modes, app state, themes
├── browser/                  browser chrome, shared components, views, hooks, utils
├── pages/                    fjord:// pages (home, search, history, bookmarks, downloads, offline, packs, …)
├── environments/             blue waters and white highlands themes
├── modes/                    private and offroad themes
└── index.css                 colour palettes per environment and mode

electron/
├── main.cjs                  window, sessions, shortcuts, ipc (every channel checks the sender)
├── tabs.cjs                  tab manager (WebContentsView) and overlay
├── protocol.cjs              fjord:// pages, map tiles and pack covers
├── store.cjs                 app.json and per-environment data
├── library.cjs               offline library
├── packs.cjs                 trip packs and .fjordpack files
├── localindex.cjs            local full-text index (sqlite fts5)
├── search/                   providers.cjs (search engines) and hybrid.cjs (one dispatch, suggestions)
├── downloads.cjs             chromium downloads
├── bookmarks-io.cjs          bookmarks.html import and export
├── settings.cjs              search engine setting
└── preload-ui.cjs, preload-fjord.cjs

docs/                         the documentation site (next.js)
public/                       logos, banners, environment photos, mode banners
```

## dev

```bash
npm install
npm run electron:dev
```

that's all: no `.env`, no keys, no servers. this starts the vite dev server and an electron window pointed at it with live reload (`fjord://` pages are forwarded to vite). `npm run dev` on its own only shows the window's screens in a normal browser, without tabs or saved data.

## docs

the full documentation is a small next.js site in `docs/` (the same docs system as arquenix):

```bash
cd docs
npm install
npm run dev
```

then open `http://localhost:3000`.

## building the desktop app

```bash
npm run electron:build
```

type-checks, builds, and packages with `electron-builder` into `release/`: an nsis installer on windows, a `.dmg` on macos, an appimage on linux. the installed app uses the bundled files and needs nothing else. the installers aren't code-signed yet, so windows and macos will warn the first time you open them.

## tech stack

electron, react, typescript, vite, tailwind, sqlite (built into electron's node)

## motivation

blue waters is my very own search engine, the goal is to make it very personal to me and fix my problems with regular browsers

## preview

![blue waters preview](public/bluewaters/preview.png)
