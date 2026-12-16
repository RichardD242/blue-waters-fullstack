![blue waters banner](/public/bluewaters-banner.png)

# blue waters

personal search engine and browser, built as a standalone electron desktop app, using the tavily search api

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

![blue waters preview](/public/bluewaters-preview.png)
