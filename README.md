<p align="center">
  <img src="public/fjordranger/logo.png" alt="fjord ranger logo" height="140">
  <img src="public/fjordranger/banner.png" alt="fjord ranger banner" height="140">
</p>

# fjord ranger

one big personal browser with two environments to choose from, built as a standalone electron desktop app. completely free: no paid api, no api key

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

the second environment, empty for now, its own look is coming


## modes ------ work needed

classic enviroments (white highlands, blue waters) for private commercial use
classified "enviroments" or modes:


![military mode](public/militarymodebanner.png)
### Military Mode (MM setting for short) - Designed for maximum privacy and reliability
first mode, tracks absolutely nothing and works smoothly

![offroad mode](public/offroadmodebanner.png)
### Offroad Mode - offline browser
second mode, designed for offline usage

## project structure

```
src/
├── main.tsx                  entry point
├── fjordranger/              the main app: welcome area + shared stuff
│   ├── App.tsx               lock → welcome → name → pick environment → environment
│   ├── environments.ts       list of environments (name + description)
│   ├── components/           IntroScreen, NameScreen, EnvironmentPicker, LockScreen
│   ├── hooks/                name, chosen environment, passcode lock, dark mode
│   └── utils/                time-of-day greeting
└── environments/
    ├── bluewaters/           coastal: search engine + browser
    │   ├── BlueWaters.tsx    the browser shell (tabs, address bar, views)
    │   ├── components/       address bar, search bar, suggestions, results, tabs, bookmarks, settings…
    │   ├── hooks/            tabs, history, bookmarks, suggestions, search engine
    │   ├── utils/            url helpers + search engines
    │   └── views/            home, search results, history
    └── whitehighlands/       alpine: empty for now
        └── WhiteHighlands.tsx

public/
├── fjordranger/              logo + banner
├── bluewaters/               logo, banner, preview
└── whitehighlands/           logo + banner

electron/                     desktop app + backend: window, preload, search + live suggestions
```

## blue waters features

### search
- free, no api key: results come from duckduckgo's lightweight html page, parsed by the electron backend and shown in blue waters' own design
- results show the site's favicon, a breadcrumb of the url, the title and a short snippet
- result count and how long the search took ("about 10 results (0.86 seconds)")
- copy link and star (bookmark) buttons on every result, click a result to open it in the same tab
- built to not get blocked: searches only run when you press enter, repeats come from a 10 minute in-memory cache, one request at a time with a short gap between them, and if duckduckgo ever shows its bot check the app pauses for a few minutes
- if search isn't available, you can open the same search on duckduckgo, startpage or ecosia (pick one in settings)

### browsing
- one address bar for both searching and visiting sites, it figures out whether you typed a url or a search
- sites open right inside the app in a real electron `<webview>`
- if a site takes too long to load, a banner offers to open it in your normal browser instead
- the address bar selects all its text on click so you can just start typing

### tabs
- open as many tabs as you want, each with its own search or site
- tab icons show what's in each tab (home, search, site, history)
- tabs are remembered and come back when you reopen the app

### private waters
- private mode (the eye icon) opens a private tab with a dark look and a "private waters" home page
- private tabs don't save search history, never ask for online suggestions, and are never saved when you close the app

### suggestions & history
- suggestions while you type: your own history shows instantly, live duckduckgo suggestions follow right below (no key needed)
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
- dark mode toggle
- open full search on: duckduckgo / startpage / ecosia
- forget my name
- set / remove passcode and lock now
- change environment, takes you back to the environment picker
- clear all data wipes everything fjord ranger has stored (with confirmation)

### privacy & security
- no accounts, no api keys, nothing to configure
- all your data (history, bookmarks, tabs, settings) is stored locally on your machine
- searches and live suggestions go through electron's main process to duckduckgo (suggestions never in private tabs)
- websites run in a sandboxed webview with no access to node or the app

## tech stack

- **electron**
- **react**
- **typescript**
- **vite**

## dev

no setup, no `.env`, no keys:

```bash
npm install
npm run electron:dev
```

this boots the vite dev server and an electron window pointed at it, with live reload. electron's main process is the backend: `electron/search.cjs` fetches and parses the search results, `electron/main.cjs` fetches the live suggestions from duckduckgo's free autocomplete.

running `npm run dev` (plain vite, browser only) still works for ui work, but without search results or online suggestions, and many sites refuse to load in the browser's iframe.

## building an installable app

```bash
npm run electron:build
```

this type-checks, builds the production bundle, and packages it with `electron-builder` into `release/` — an nsis installer on windows, a `.dmg` on macos, and an appimage on linux. visited sites render in a real `<webview>` instead of an iframe, so far fewer sites refuse to load.

# how to use

- `npm run electron:dev` to try it as a desktop app, or grab an installer from `release/` after `npm run electron:build`

# motivation

blue waters is my very own search engine, the goal is to make it very personal to me and fix my problems with regular browsers

## preview

![blue waters preview](public/bluewaters/preview.png)
