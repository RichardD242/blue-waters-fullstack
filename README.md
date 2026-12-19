<p align="center">
  <img src="public/fjordranger/logo.png" alt="fjord ranger logo" height="140">
  <img src="public/fjordranger/banner.png" alt="fjord ranger banner" height="140">
</p>

# fjord ranger

one big personal browser with two environments to choose from, built as a standalone electron desktop app, using the tavily search api

## getting started

1. the welcome screen greets you with **fjord ranger**, click "begin your journey here"
2. tell it your name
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
    │   ├── api/              tavily search
    │   ├── components/       address bar, tabs, results, bookmarks, settings…
    │   ├── hooks/            tabs, history, bookmarks
    │   ├── utils/            url helpers, search cache
    │   └── views/            home, search, history
    └── whitehighlands/       alpine: empty for now
        └── WhiteHighlands.tsx

public/
├── fjordranger/              logo + banner
├── bluewaters/               logo, banner, preview
└── whitehighlands/           logo + banner

electron/                     desktop app: window, preload, tavily key handling
api/                          serverless tavily proxy for web deploys
```

## blue waters features

### search
- web search powered by tavily, only fires on submit so it doesn't burn credits on every keystroke
- results show the site's favicon, a breadcrumb of the url, the title and a short snippet
- result count and how long the search took ("about 5 results (0.84 seconds)")
- searches are cached locally, so repeating a search loads instantly and doesn't cost another credit
- copy link button on every result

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
- private tabs don't save search history, don't use or fill the search cache, and are never saved when you close the app

### suggestions & history
- suggestions while you type, pulled from your own search history, no api calls
- navigate suggestions with the arrow keys, enter to pick, escape to close
- history page with your last 50 searches, click one to search it again
- delete all history with one button (asks you to confirm first)

### bookmarks
- star any result to save it
- "saved" button on the results page shows all your bookmarks with a count, remove them anytime

### personal touches
- asks for your name on first launch and greets you with good morning / afternoon / evening
- dark mode, follows your system theme by default and remembers your choice

### passcode lock
- set a passcode in settings to lock the app
- passcode is stored as a sha-256 hash, never as plain text
- stays unlocked for 30 minutes, then asks again
- lock now button, and remove passcode (with confirmation)

### settings
- dark mode toggle
- forget my name
- set / remove passcode and lock now
- change environment, takes you back to the environment picker
- clear all data wipes everything fjord ranger has stored (with confirmation)

### privacy & security
- your tavily api key stays in electron's main process and is never bundled into the ui
- all your data (history, bookmarks, tabs, settings) is stored locally on your machine, nothing goes to a server except the search itself
- websites run in a sandboxed webview with no access to node or the app

## tech stack

- **electron**
- **react**
- **typescript**
- **vite**

## dev

get a free tavily key at [tavily.com](https://tavily.com) and drop it into `.env`

```
TAVILY_API_KEY=your-key-here
```

```bash
npm install
npm run electron:dev
```

this boots the vite dev server and an electron window pointed at it, with live reload. the search request goes through electron's main process (`electron/main.cjs`), which attaches the tavily key server-side so it's never bundled into the ui.

the free plan gives 1000 credits a day and each basic search costs 1 credit so search only fires on submit not on every keystroke to keep it cheap

running `npm run dev` (plain vite, browser only) still works too — it falls back to the local `/api/tavily/search` proxy for search and a sandboxed iframe for site visits.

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
