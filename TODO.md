# fjord ranger — todo

## now

- [x] pull the latest from github (military + offroad banners, modes section in the readme)
- [x] **modes** setting in settings: normal / military / offroad (works in every environment)
- [x] **normal**: a regular browser, history, tabs and bookmarks are saved like before
- [x] **military mode (MM)**: leaves no traces
  - [x] no search history, nothing new written to disk
  - [x] tabs live in memory only and are gone when you leave MM or close the app
  - [x] no online suggestions (typing never leaves the computer)
  - [x] websites run in a separate in-memory session: cookies, cache and site data vanish when the app closes
  - [x] "do not track" + global privacy control headers, all site permission requests (camera, location, …) denied
  - [x] no favicons fetched for results, searches never cached
  - [x] clear MM's browsing session when you leave military mode
- [x] **offroad mode**: offline use for hikers / field work
  - [x] "save offline" button on any page (stored as one file on this computer)
  - [x] offline library: list, search, open and delete saved pages, works without internet
  - [x] clear "you're offline" message when searching without a connection, pointing to the library
- [x] **white highlands**: same browser as blue waters with its own logo, name and a dark graphite colour palette
  - [x] its own history, tabs and bookmarks (separate from blue waters)
- [x] share the browser code between both environments (one browser, two themes)
- [x] private tabs in normal mode get their own in-memory session too (no shared cookies)
- [x] when duckduckgo shows its bot check, fall back to opening the normal duckduckgo results page instead of an error
- [x] readme: modes section, white highlands, banners

- [x] **real browser architecture**: the main process owns the tabs (WebContentsView), fjord:// pages, two preloads, sessions per environment, session restore, keyboard shortcuts
- [x] app data moved from localStorage to the main process (with a one-time migration)

- [x] **fjord hybrid search**, local index, browser menu, bookmarks, downloads, error screens
- [x] **offline library** and **trip packs** with .fjordpack sharing

## later / needs a decision

- [x] **search that can't get blocked**: web search uses the search engine's own page (google, brave search, duckduckgo, custom); fjord ranger's own local search uses an sqlite fts5 index. no docker, no keys
- [x] **offline maps**: gpx routes and user-provided mbtiles maps, fully local, no tile downloads
- [ ] rename the github repo to `fjordranger` (then update the local remote)
- [ ] text inside pdfs isn't searchable yet (pdfs are found by title and source); needs a pdf text extractor
- [ ] vector map files (pbf mbtiles) aren't drawn, only raster (png / jpg) tiles
- [ ] code signing for the installers
