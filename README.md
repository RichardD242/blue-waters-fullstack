<p align="center">
  <img src="public/fjordranger/logo.png" alt="fjord ranger logo" height="140">
  <img src="public/fjordranger/banner.png" alt="fjord ranger banner" height="140">
</p>

# fjord ranger

a calm desktop browser for windows, built on chromium (electron), with an offline workspace for trips. browse the web in one of two environments, blue waters or white highlands, and switch to offroad mode for your offline library, trip packs and maps you make yourself with fjord atlas. it works right after unzipping: no account, no api key, no docker, no server to run. everything it keeps stays on your computer.

fjord ranger isn't a search engine. web searches open on the search engine you choose; its own search only looks through what's on this computer.

## getting started

1. the welcome screen greets you with **fjord ranger**, click "begin your journey here"
2. tell it your name (or skip)
3. pick your environment, blue waters or white highlands
4. browse. switch environment or mode any time from the menu at the right end of the toolbar

## environments

![blue waters banner](public/bluewaters/banner.png)

### blue waters, coastal environment

the original fjord ranger environment: the coast, in blue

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
- your trip packs are on the home page, ready to open
- a globe in the toolbar opens fjord atlas, to make offline maps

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
- saved pages are snapshots: videos, live content and anything behind a login may not work offline
- the text inside pdfs is read on this computer (mozilla's pdf.js, in a background thread) and searched with excerpts; the pdf itself is never changed. scanned pdfs (pages that are pictures) and password-protected pdfs can't be read and say so in the library; they're still found by title. nothing is sent anywhere to read them
- saving the same address again updates the copy in place: same item, tags and trip packs. a failed update keeps the previous copy

- pictures that a website only loads while you scroll are loaded before the page is saved (up to 10 seconds). pages that build themselves with scripts while you scroll can still miss some
- the **reading view** shows a saved article without the page around it, in five text sizes. mark a passage to keep it as a note with its source, and put it in a trip pack. finding the article is done on this computer with fixed rules, so it doesn't work on every page; the saved page is always one click away

**saving pages** (in both environments, in standard and offroad mode)

- the save button next to the address bar (or ctrl + s) keeps the page you're on, or puts it straight into a trip pack. a check mark means it's already saved
- **save open tabs** saves several open websites into a new or existing trip pack in one go. you choose the pages; private tabs are never listed. it shows what was saved, what wasn't and why, and "try again" repeats only what's missing. pages you already saved are used again
- pages that show a sign-in form or a website's error are left out when saving several. a saved page is what you saw, including anything shown because you were signed in; what you typed into password and text fields isn't kept

**trip packs** (`fjord://packs`)

- a pack collects the resources for one journey: maps and routes, documents, web pages, notes, images, plus a checklist and your notes
- packs point to library items instead of copying them. removing something from a pack keeps the file; deleting a file from the library takes it out of every pack
- "ready offline" only when every file is really on this computer and usable, and every route is covered by one of the pack's maps (the map view shows one map at a time). coverage is checked from the map tiles really in the file along the route (at the map's own detail, up to zoom 14), never from a map's declared area; damaged, cut-off or empty tiles don't count. each route is ready, partial, route only, map needed or invalid, and the pack says why in plain words
- the top of a pack lists what won't work offline yet, each with the step that fixes it: save the page again, add a map you already have, make one in atlas, or take a missing file out. it looks at the files themselves (cut-off pages, damaged pdfs and pictures), not only at whether they exist
- **open trip** opens the pack's pages, documents and map in tabs, without opening anything twice. without a connection it opens your saved copies; with one, the live websites, and a website that can't be reached turns into its saved copy
- share a pack as one `.fjordpack` file (a versioned manifest with the resources inside, compressed). opening one checks the format, size limits and file types and never uses file names or paths from inside the file
- an optional sample trip (home page, "try a sample trip") has a map, a made-up route, a page and a note. it's labelled as a sample and can be removed in one step

**fjord maps** (`fjord://maps`, from offroad home, the menu, the library or a trip pack)

- a large interactive map drawn by MapLibre GL JS from a local map file: protomaps `.pmtiles` vector maps (in a palette like a printed outdoor map: warm paper land, soft woods, calm water, brown dashed footpaths) and raster `.mbtiles` / `.pmtiles` with png or jpg tiles. webp picture maps aren't supported yet (no reliable way to check their tiles); anything else is named as unsupported
- an offline map of innsbruck and its surroundings ships with the app (OpenStreetMap data of 24 December 2026, 7.7 MB): add it with one click, verified by size and sha-256, never copied twice. future regions can be downloaded once over https from the catalog, with progress, cancel and retry; nothing is offered that doesn't exist
- gpx routes (tracks, segments and routes) show on the map with distance, climb and waypoints; fit, zoom and a metric scale. the parts of a route no map covers are drawn dashed
- the map reads its file only through a bounded byte-range bridge (a library map id, nothing else); fonts, symbols and the map worker ship inside the app. no server, no network: it works after a restart with wi-fi off
- credits (© OpenStreetMap contributors, ODbL) stay visible on the map; data sources and how the region is built are in `maps/README.md`
- routes and maps are for planning and reference: no live position, no turn-by-turn navigation. a map page saved from a website is only a picture of that page; an interactive map needs its own map file

**fjord atlas** (`fjord://atlas`, offroad mode only: the globe in the toolbar)

- **what it does:** makes an offline map of any area you choose. Find a place, or select an area and adjust its corners (mouse or arrow keys), or fit it to a route. Pick standard (zoom 14) or detailed (zoom 15) and a name. Before saving you see an estimated size worked out from the source itself, plus the download.
- **where the data comes from:**
  - The Protomaps build of OpenStreetMap on Source Cooperative (data of 31 March 2026; Atlas shows the date it reads from the source).
  - It's read in byte ranges by go-pmtiles, which ships with the app. Only the chosen area is downloaded, never the 135 GB world archive, and the source is never used as a live map.
  - An area inside a Protomaps map that's already in the library can be cut from it offline.
- **the preview:** the world map in Atlas is a small overview and gets rough up close. Where you already have a detailed map, Atlas draws that one instead. Nothing is loaded from the internet to draw it.
- **already saved:** if the same area and detail is already in the library, Atlas offers that map for the trip pack instead of making a copy. This needs no connection.
- **checks:** every map is checked before it joins the library (integrity, format, area, detail, sampled tiles). It keeps its source, date, licence and area.
- **trip packs:** from a pack, Atlas fits the area to the pack's route and saves the map into that pack.
- **cancelling:** cancel at any time. Nothing half-made is kept. Leaving offroad mode stops a map that's being made.
- **gated:** outside offroad mode the page only explains this and offers to turn offroad on. Private tabs and websites can't use it.
- **more:** sources, licences, limits and safety rules are in `atlas/README.md`.

## everyday browsing

- every tab is a real chromium page that stays alive in the background: switching tabs never reloads. tabs nobody looked at for 30 minutes give their memory back and reload when you open them again (never tabs playing sound, with something typed in, downloading, private tabs or fjord pages)
- back, forward, reload (stop while loading), tab icons and titles, loading spinner, middle-click closes, tabs shrink before they scroll
- drag tabs to reorder them; pin tabs (they stay in front and come back next time); right-click a tab to duplicate, pin, mute, close other tabs or close tabs to the right
- a speaker on tabs that play sound; click it to mute
- right-click menus on links, images, selected text, text fields and pages (open in new or private tab, copy, save image, search the web for the selection, save page offline, print)
- find on page (ctrl/cmd + f) with the number of matches, enter / shift + enter or f3 to move between them
- zoom with ctrl/cmd + plus, minus and 0 or ctrl + mouse wheel, remembered per site and environment. the address bar shows the zoom when it isn't 100 %; click it to reset
- favorites under the search field on the home page, separate for each environment
- links that open a new window open a new tab; mailto and tel links go to your system apps
- a bookmark star for the current page; `fjord://bookmarks` with folders, rename, remove, import and export (the bookmarks.html format every browser uses)
- `fjord://history` with past searches and pages you visited
- downloads go to your downloads folder (or a folder you choose in settings, or ask every time) through chromium; `fjord://downloads` shows progress, pause, resume, cancel, try again, open and show in folder
- the lock or site warning in the address bar opens site information: the real address, whether the connection is secure, and the camera, microphone, location and notification permissions for that site
- a clear error screen when a page can't load (the real address stays in the address bar) and a crash screen with reload
- the menu at the right of the toolbar: environment, mode, bookmarks, history, downloads, offline library, trip packs, reopen closed tab, settings, about

### keyboard

ctrl/cmd + s save the page, + t new tab, + shift + t reopen closed tab, + w close, + l address bar, + r or f5 reload, + f find, + plus / minus / 0 zoom, alt + left / right back and forward, ctrl + tab / ctrl + shift + tab switch tabs, ctrl + 1 to 9 jump to a tab. they also work while a website has focus

### settings

appearance, search engine, passcode lock, profile (environment, name), import from chrome, downloads, backup, data (clear this environment's history, cookies and site data, or site permissions; or clear everything), about, mode. the passcode locks the interface after 30 minutes and hides every page; it doesn't encrypt your files.

### moving from chrome

after you choose your environment (and any time later in settings) fjord ranger offers to bring over chrome's bookmarks and history: pick the chrome profile, the environment, and bookmarks, history or both. folders, titles, addresses and dates are kept; nothing that's already there is duplicated or overwritten. history brings the 5,000 most recent pages, read from a consistent copy that includes chrome's most recent changes (if chrome is busy writing, close it and try again). chrome's files are only read and never changed. the result says exactly how many new bookmarks and pages were added. passwords, cookies, payment details and private browsing are never read. you can skip it. other browsers: export their bookmarks as a bookmarks.html file and import it on the bookmarks page.

### backup

settings, backup saves one `.fjordbackup` file (a plain tar archive) with the bookmarks, history, tabs, favorites, zoom and site permissions of every environment, the offline library, trip packs, the search engine and a few preferences. it never contains private tabs, military mode, cookies or site data, saved passwords or your passcode. restoring checks the whole file and every resource in it first, shows what's in it and asks before replacing anything; your current data is kept in `<userData>/before-restore` (the previous copy is only replaced after a restore succeeded), your passcode stays, and fjord ranger starts again. if a restore fails halfway, exactly the steps that happened are undone.

## privacy

- no accounts, no telemetry
- websites must ask before they use your camera, microphone, location or notifications, with the real site named in the question; anything else a site asks for is refused. private tabs and military mode refuse all of them
- private tabs share one in-memory session that's wiped when the last private tab closes, when you leave the environment and when fjord ranger quits. the next private tab always starts a brand-new session. nothing from them goes into history, normal suggestions, saved tabs, icons, zoom or the normal downloads list (files you downloaded on purpose stay where you saved them)
- saved pages, documents and pdfs open in a separate viewer with no network access and scripts turned off, so a saved copy can't contact anything or run code. links in it open the real website in a normal page
- the lock in the address bar reflects the actual connection: an https page that loads parts of itself without encryption shows "not fully secure"
- certificate errors are chromium's own: fjord ranger never hides or skips them
- your data stays on this computer: `<userData>/app.json`, per-environment `tabs.json`, `history.json`, `visits.json`, `bookmarks.json`, `favorites.json`, `zoom.json` and `permissions.json`, `library/`, `packs.json` and the search index
- online search talks to the search engine you picked, like in any browser
- fjord ranger doesn't make you anonymous and doesn't promise that nothing can ever be traced

## architecture

fjord ranger is built the way chromium-based browsers are:

- **the main process owns the tabs** (`electron/tabs.cjs`): every tab is a `WebContentsView`; only the active one is attached to the window
- **the window only draws the browser chrome** (tab bar, toolbar) and the full-window screens (lock, welcome, name, environment picker). while one of those shows, no page is visible
- **fjord ranger's own pages are real pages at `fjord://` addresses** (`electron/protocol.cjs`): home, search, history, bookmarks, downloads, offline, packs, settings. dropdowns and the menu are drawn in a small overlay page above the website
- **two preloads**: `preload-ui.cjs` for the window, `preload-fjord.cjs` for fjord pages (it exposes nothing on websites). websites run sandboxed with no node access, can't open `fjord://` pages or load their files, and every ipc channel checks who is asking. fjord atlas's channels also check the page (`fjord://atlas`), the tab (not private) and the mode (offroad)
- **data in the main process**: `store.cjs` (app state, history, visits, bookmarks), `library.cjs`, `packs.cjs`, `localindex.cjs` (fts5), `search/` (providers and the hybrid dispatch), `downloads.cjs`

## project structure

```
src/
├── main.tsx                  entry: the window ui, or the fjord:// page for this address
├── fjordranger/              welcome area, environments, modes, app state, themes
├── browser/                  browser chrome, shared components, views, hooks, utils
├── pages/                    fjord:// pages (home, search, history, bookmarks, downloads, offline, packs, about, …)
├── environments/             blue waters and white highlands themes
├── modes/                    private and offroad themes
└── index.css                 colour palettes per environment and mode

electron/
├── main.cjs                  window, sessions, shortcuts, ipc (every channel checks the sender)
├── tabs.cjs                  tab manager (WebContentsView) and overlay
├── protocol.cjs              fjord:// pages, map tiles and pack covers
├── store.cjs                 app.json and per-environment data
├── library.cjs               offline library
├── capture.cjs               saving several open tabs into a trip pack
├── file-check.cjs            is a saved file complete and readable
├── mhtml.cjs                 the article's html and pictures out of a saved page
├── sample-page.cjs           the page in the sample trip
├── packs.cjs                 trip packs and .fjordpack files
├── localindex.cjs            local full-text index (sqlite fts5)
├── search/                   providers.cjs (search engines) and hybrid.cjs (one dispatch, suggestions)
├── downloads.cjs             chromium downloads (pause, resume, retry, folder)
├── permissions.cjs           camera, microphone, location, notification requests per environment
├── chrome-import.cjs         read-only chrome bookmarks and history import
├── pdf-text.cjs              pdf text for the search index (pdf.js in a worker thread)
├── tile-check.cjs            is a map tile readable, damaged or empty
├── maps.cjs                  map regions (catalog, install, download) and the map view's read bridge
├── coverage.cjs              does a map really cover a route (from its tiles)
├── pmtiles-file.cjs          reading .pmtiles files in byte ranges
├── atlas.cjs                 fjord atlas: source checks, the extractor process, verifying and saving new maps
├── backup.cjs                .fjordbackup files (tar) and restore
├── bookmarks-io.cjs          bookmarks.html import and export
├── settings.cjs              search engine setting
└── preload-ui.cjs, preload-fjord.cjs

public/                       logos, banners, environment photos, mode banners
                              fjordranger/about-hike.webp: the photo on fjord://about
```

## dev

```bash
npm install
npm run atlas:tools
npm run electron:dev
```

`atlas:tools` is needed once in a fresh checkout. it downloads fjord atlas's map maker (go-pmtiles for windows, about 59 MB unpacked), checks it against its pinned sha-256 and puts it in `atlas/bin/`. without it everything works except making new maps. no `.env`, no keys, no servers. this starts the vite dev server and an electron window pointed at it with live reload (`fjord://` pages are forwarded to vite). `npm run dev` on its own only shows the window's screens in a normal browser, without tabs or saved data.

### tests

```bash
npm test                                                             # a few seconds, no internet needed
npm run test:packaged -- "release/win-unpacked/Fjord Ranger.exe"     # windows, about 40 seconds
npm run test:trips -- "release/win-unpacked/Fjord Ranger.exe"        # windows, about 2 minutes, no internet needed
```

`npm test` runs the app's own modules in a temporary profile: search, separate environments, local files, map coverage, trip packs and atlas's decisions. `test:packaged` starts a real packaged build and uses atlas in it: window sizes, making a map online and offline, using it again after a restart, sharing it, and every way it can fail. it downloads a few megabytes from the map source and never touches your own profile. `test:trips` prepares, reopens, shares and repairs whole trips against a small website of its own, including with the connection cut.

## building the desktop app

```bash
npm run electron:build
```

fetches fjord atlas's map extractor (go-pmtiles, pinned and sha-256 checked: `npm run atlas:tools`), type-checks, builds, and packages with `electron-builder` into `release/`: an nsis installer on windows, a `.dmg` on macos, an appimage on linux. build each on its own system (or in ci). the installed app uses the bundled files and needs nothing else.

### signing and updates (not done yet)

the installers are **not code-signed** and fjord ranger has **no automatic updates**; it never contacts an update server. windows smartscreen and macos gatekeeper will warn the first time it opens, and on pcs with smart app control turned on windows can block it completely. what was found about signing on windows, including free options, is in `docs/windows-signing.md`. what's prepared and what's still needed:

- **windows**: a code signing certificate (ov or ev, or a cloud signing service such as azure trusted signing). with a certificate file, set `CSC_LINK` (path or base64 of the .pfx) and `CSC_KEY_PASSWORD` before `npm run electron:build`; electron-builder signs the app and the installer
- **macos**: an apple developer id application certificate in the keychain (or `CSC_LINK` / `CSC_KEY_PASSWORD`) for signing, and notarization with `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID` plus `"notarize": true` under `build.mac`. the hardened runtime and entitlements (`build/entitlements.mac.plist`) are already configured
- **linux**: appimages are usually unsigned; publish a checksum next to the file
- **updates**: add `electron-updater`, a `publish` target (for example github releases) instead of `"publish": null`, and an update check in the main process. on macos updates only work with signed builds, so signing comes first
- keep certificates and passwords out of the repository (environment variables or ci secrets only)

## tech stack

electron, react, typescript, vite, tailwind, sqlite (built into electron's node)

## motivation

fjord ranger started as blue waters, my very own search engine, and grew into a browser. the goal is still the same: make it very personal to me and fix my problems with regular browsers

## preview

![blue waters preview](public/bluewaters/preview.png)
