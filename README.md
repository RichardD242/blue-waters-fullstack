<p align="center">
  <img src="public/fjordranger/logo.png" alt="fjord ranger logo" height="140">
  <img src="public/fjordranger/banner.png" alt="fjord ranger banner" height="140">
</p>

# fjord ranger

one big personal browser with two environments to choose from, built as a standalone electron desktop app. search results come from your own searxng server (free) or the brave search api

## getting started

1. the welcome screen greets you with **fjord ranger**, click "begin your journey here"
2. tell it your name (or skip)
3. it greets you by the time of day ("Good Morning Andrew,") and asks you to choose your environment
4. pick one of the two, fullscreen side by side, click the picture to enter

you can switch anytime in settings → change environment

## environments

![blue waters banner](public/bluewaters/banner.png)

### blue waters — coastal environment

personal search engine and browser, the original fjord ranger environment

![white highlands banner](public/whitehighlands/banner.png)

### white highlands — alpine environment

the same browser as blue waters in a dark graphite / charcoal palette with its own logo. it keeps its own history, tabs and bookmarks, separate from blue waters

## modes

classic environments (white highlands, blue waters) for private commercial use. on top of that, a mode can be picked in settings → mode. a mode replaces the environment's look completely: its own palette, always dark, no logo, just its name in the big fjord ranger lettering (pt serif). switching back to standard brings your environment's design back

| mode | what it does |
|---|---|
| standard | a regular browser in your environment's design: history, tabs and bookmarks are saved on this computer |
| military (MM) | leaves no traces · palette carbon / steel `#141719 #1C2022 #292F32 #626D70 #A1ADB3` |
| offroad (OR) | offline use · palette technical / alpine `#252B30 #39434A #4C5962 #A9B6BA #E1E6E4` |

![military mode](public/modes/military-banner.png)
### Military Mode (MM setting for short) - Designed for maximum privacy and reliability

first mode, tracks absolutely nothing and works smoothly:
- no search history, no saved tabs, no bookmarks, nothing is written to disk
- websites run in a separate in-memory session: cookies, cache and site data are wiped when you leave military mode or close the app
- no online suggestions, typing never leaves the computer
- searches are never cached, result favicons aren't loaded
- every site gets "do not track" + global privacy control, and all permission requests (camera, microphone, location, notifications…) are denied

![offroad mode](public/modes/offroad-banner.png)
### Offroad Mode - offline browser

second mode, designed for offline usage (hikers, field work):
- a download button next to the address bar saves the page you're on to this computer (one file per page)
- the offline pages list (wifi-off button) shows everything saved, searchable, opens without internet, delete anytime
- searching without a connection tells you you're offline and points to your saved pages
- keeps its own history, tabs and bookmarks, separate from the environments

## architecture

fjord ranger is built the way chromium-based browsers are:

- **the main process owns the tabs.** every tab is a real chromium page (`WebContentsView`, see `electron/tabs.cjs`). only the active one is shown; the others stay alive in the background, so switching tabs never reloads (scroll position, forms and videos keep their state). restored tabs load lazily the first time you open them
- **the window only draws the "chrome"**: tab bar, back / forward / reload, address bar and the toolbar buttons, plus the full-window screens (lock, welcome, name, environment picker). while one of those shows, no page is visible, and a locked app never shows a website
- **fjord ranger's own pages are real pages at `fjord://` addresses** (like `chrome://`): `fjord://home`, `fjord://search?q=…`, `fjord://history`, `fjord://offline`, `fjord://settings`. they have real back / forward history. websites can't open them
- **two preloads**: `preload-ui.cjs` for the window, `preload-fjord.cjs` for fjord pages (it exposes nothing on websites). websites run sandboxed with no node access, and every ipc channel checks who is asking
- **sessions per environment**: blue waters, white highlands and offroad each have their own persistent session (separate logins and cookies); military mode and private tabs use in-memory sessions that are wiped
- **data in the main process** (`electron/store.cjs`): `<userData>/app.json` plus `tabs.json`, `history.json` and `bookmarks.json` per environment. military mode keeps everything in memory only

### keyboard

ctrl/cmd + t new tab · + w close · + l address bar · + r / f5 reload · alt + ← / → back / forward · ctrl + tab / ctrl + shift + tab switch tabs · ctrl + 1…9 jump to a tab. they also work while a website has focus

## project structure

```
src/
├── main.tsx                  entry point
├── fjordranger/              the main app: welcome area + shared stuff
│   ├── App.tsx               lock → welcome → name → pick environment → browser
│   ├── environments.ts       list of environments (name + description)
│   ├── modes.ts              normal / military / offroad
│   ├── components/           IntroScreen, NameScreen, EnvironmentPicker, LockScreen
│   ├── hooks/                name, environment, mode, passcode lock, dark mode
│   └── utils/                time-of-day greeting
├── browser/                  the browser every environment uses
│   ├── Browser.tsx           tabs, address bar, mode badges, views
│   ├── theme.ts              what an environment can change (name, logo, colours, storage)
│   ├── storage.ts            on this computer, or memory only (military mode)
│   ├── components/           address bar, search bar, suggestions, results, tabs, bookmarks, settings…
│   ├── hooks/                tabs, history, bookmarks, suggestions, search engine
│   ├── utils/                url helpers + search engines
│   └── views/                home, search results, history, offline pages
├── environments/
│   ├── bluewaters/theme.ts   coastal: blue
│   └── whitehighlands/theme.ts  alpine: graphite
├── modes/
│   ├── military/theme.ts     carbon / steel
│   └── offroad/theme.ts      technical / alpine
└── index.css                 colour palettes per environment and mode

public/
├── fjordranger/              logo + banner
├── bluewaters/               logo, banner, preview, picker photo
├── whitehighlands/           logo, banner, picker photo
└── modes/                    military + offroad banners

electron/                     main process: window, tabs (tabs.cjs), fjord:// (protocol.cjs), data (store.cjs), search, offline pages, preloads
searxng/                      docker setup for your own search server
```

## browser features (blue waters + white highlands)

### search
- results come as json from a legitimate source and are always drawn in fjord ranger's own design, never a search engine's page:
  - **searxng**: your own free metasearch server (see [searxng/README.md](searxng/README.md)), default `http://localhost:8888`
  - **brave search api**: official api, needs a key from [brave.com/search/api](https://brave.com/search/api/)
- pick the source in settings → search, with a test button for each
- results show the site's favicon, a breadcrumb of the url, the title and a short snippet
- result count and how long the search took ("about 10 results (0.86 seconds)")
- copy link and star (bookmark) buttons on every result, click a result to open it in the same tab
- searches only run when you press enter, repeats come from a 10 minute in-memory cache (never in military mode)
- clear messages when the search server can't be reached, you're offline, no source is set up, or you're rate limited

### browsing
- one address bar for both searching and visiting sites, it figures out whether you typed a url or a search
- fjord ranger's own pages have their own addresses: `fjord://home`, `fjord://search?q=…`, `fjord://history`, `fjord://offline`, type one to go there
- every tab is a real chromium page that stays alive in the background (no reload when switching)
- back, forward and reload (stop while loading) next to the address bar, tab icons from the site, loading spinner, middle-click closes a tab
- links that open a new window (target=_blank, ctrl/middle-click) open a new tab instead
- the address bar selects all its text on click so you can just start typing

### tabs
- open as many tabs as you want, each with its own search or site
- tab icons show what's in each tab (home, search, site, history)
- tabs are remembered and come back when you reopen the app

### private waters
- private mode (the eye icon) opens a private tab with a dark look and a "private waters" home page
- private tabs don't save search history, never ask for online suggestions, are never saved when you close the app, and run in their own in-memory website session (no shared cookies)

### suggestions & history
- suggestions while you type: your own history shows instantly, live suggestions from your search source follow right below
- private tabs only use your local history
- navigate suggestions with the arrow keys, enter to pick, escape to close
- history page with your last 50 searches, click one to search it again
- delete all history with one button (asks you to confirm first)

### bookmarks
- star any result to save it
- "saved" button on the results page shows all your bookmarks with a count, click one to open it, remove them anytime

### personal touches
- asks for your name on first launch (skippable) and greets you with good morning / afternoon / evening
- dark mode, follows your system theme by default and remembers your choice

### passcode lock
- set a passcode in settings to lock the app
- passcode is stored as a sha-256 hash, never as plain text
- stays unlocked for 30 minutes, then asks again
- lock now button, and remove passcode (with confirmation)

### settings
- a full settings window with sections: mode, appearance, search, security, profile, data
- dark mode toggle (modes always use their own dark palette)
- search: results source (searxng address or brave key), with a test button
- forget my name
- set / remove passcode and lock now
- change environment, takes you back to the environment picker
- clear all data wipes everything fjord ranger has stored (with confirmation)

### privacy & security
- no accounts; all your data (history, bookmarks, tabs, settings) is stored locally on your machine
- searches and live suggestions go from electron's main process to your searxng server or brave, with an honest `FjordRanger/<version>` user-agent (suggestions never in private tabs or military mode)
- with searxng on your own computer, your searches only leave it through searxng
- the brave key is encrypted with the system keychain (electron safeStorage), never stored as plain text and never visible to the page
- websites run in sandboxed chromium pages with no access to node, the app or fjord ranger's data

## tech stack

- **electron**
- **react**
- **typescript**
- **vite**

## dev

start the search server first (needs docker, see [searxng/README.md](searxng/README.md)):

```bash
cd searxng && docker compose up -d && cd ..
npm install
npm run electron:dev
```

no `.env` needed. to use brave instead, add your key in settings → search.

this boots the vite dev server and an electron window pointed at it, with live reload. electron's main process is the backend: `electron/search/` asks searxng or brave for results and suggestions, `electron/settings.cjs` keeps the search settings and the encrypted brave key.

running `npm run dev` (plain vite, browser only) still works for ui work, but without search results or online suggestions, and many sites refuse to load in the browser's iframe.

## building an installable app

```bash
npm run electron:build
```

this type-checks, builds the production bundle, and packages it with `electron-builder` into `release/` — an nsis installer on windows, a `.dmg` on macos, and an appimage on linux. every tab is a real chromium page, so sites load like in any browser.

# how to use

- `npm run electron:dev` to try it as a desktop app, or grab an installer from `release/` after `npm run electron:build`

# motivation

blue waters is my very own search engine, the goal is to make it very personal to me and fix my problems with regular browsers

## preview

![blue waters preview](public/bluewaters/preview.png)
