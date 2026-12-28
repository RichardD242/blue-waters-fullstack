// Preload for fjord:// pages (home, search, history, offline, settings, suggestions).
// Every tab gets this file because a tab can go from a fjord:// page to a website and back,
// but it only exposes anything when the page really is a fjord:// page. On websites it does nothing,
// and the main process refuses fjord channels from anything that isn't a fjord:// frame anyway.
const { contextBridge, ipcRenderer } = require("electron");

if (window.location.protocol === "fjord:") {
  const on = (channel) => (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  };

  // only plain values cross: an area, a detail level, a source id, a name, a pack, a size
  const atlasRequest = (r) => ({
    bbox: Array.isArray(r?.bbox) ? r.bbox.slice(0, 4).map(Number) : null,
    detail: String(r?.detail ?? ""),
    sourceId: String(r?.sourceId ?? ""),
    name: String(r?.name ?? "").slice(0, 200),
    packId: r?.packId ? String(r.packId) : null,
    estimate: Number(r?.estimate) || null,
  });

  contextBridge.exposeInMainWorld("electron", {
    isElectron: true,
    context: "fjord",
    app: {
      get: () => ipcRenderer.invoke("app:get"),
      set: (patch) => ipcRenderer.invoke("app:set", patch),
      lock: () => ipcRenderer.invoke("app:lock"),
      setPasscode: (pin) => ipcRenderer.invoke("app:set-passcode", String(pin)),
      removePasscode: () => ipcRenderer.invoke("app:remove-passcode"),
      clearAll: () => ipcRenderer.invoke("app:clear-all"),
      onChanged: on("app:changed"),
    },
    chrome: {
      profiles: () => ipcRenderer.invoke("chrome:profiles"),
      importData: (options) => ipcRenderer.invoke("chrome:import", options),
    },
    clearData: (what) => ipcRenderer.invoke("data:clear", what),
    page: {
      info: () => ipcRenderer.invoke("page:info"),
      navigate: (url) => ipcRenderer.invoke("page:navigate", String(url)),
    },
    // every search box goes through here: website, web search or search on this device
    searchDispatch: (text, scope) => ipcRenderer.invoke("search:dispatch", String(text), scope ?? "auto"),
    suggest: (query) => ipcRenderer.invoke("suggest", String(query)).catch(() => []),
    openSuggestion: (item) => ipcRenderer.invoke("suggestion:open", item),
    localSearch: (query) => ipcRenderer.invoke("local:search", String(query)),
    searchSettings: {
      get: () => ipcRenderer.invoke("search-settings:get"),
      set: (patch) => ipcRenderer.invoke("search-settings:set", patch).catch(() => ({ ok: false, error: "couldn't save" })),
    },
    library: {
      list: () => ipcRenderer.invoke("library:list").catch(() => []),
      get: (id) => ipcRenderer.invoke("library:get", String(id)),
      open: (id) => ipcRenderer.invoke("library:open", String(id)),
      update: (id, patch) => ipcRenderer.invoke("library:update", String(id), patch),
      remove: (id) => ipcRenderer.invoke("library:remove", String(id)),
      createNote: (note) => ipcRenderer.invoke("library:note", note),
      importFiles: () => ipcRenderer.invoke("library:import"),
      route: (id) => ipcRenderer.invoke("library:route", String(id)),
      search: (query) => ipcRenderer.invoke("library:search", String(query)),
      refresh: (id) => ipcRenderer.invoke("library:refresh", String(id)),
      article: (id) => ipcRenderer.invoke("library:article", String(id)),
      articleImage: (id, address) => ipcRenderer.invoke("library:article-image", String(id), String(address)),
      highlight: (id, quote) => ipcRenderer.invoke("library:highlight", String(id), String(quote).slice(0, 20_000)),
      onChanged: on("data:changed"),
    },
    maps: {
      regions: () => ipcRenderer.invoke("maps:regions").catch(() => []),
      install: (regionId) => ipcRenderer.invoke("maps:install", String(regionId)),
      cancel: (regionId) => ipcRenderer.send("maps:cancel", String(regionId)),
      dismiss: (regionId) => ipcRenderer.send("maps:dismiss", String(regionId)),
      read: (itemId, offset, length) => ipcRenderer.invoke("maps:read", String(itemId), Number(offset), Number(length)),
      coverage: (routeId, mapIds) => ipcRenderer.invoke("maps:coverage", String(routeId), Array.isArray(mapIds) ? mapIds.map(String) : []),
      onChanged: on("maps:changed"),
    },
    packs: {
      list: () => ipcRenderer.invoke("packs:list"),
      get: (id) => ipcRenderer.invoke("packs:get", String(id)),
      create: (info) => ipcRenderer.invoke("packs:create", info ?? {}),
      update: (id, patch) => ipcRenderer.invoke("packs:update", String(id), patch),
      duplicate: (id) => ipcRenderer.invoke("packs:duplicate", String(id)),
      remove: (id) => ipcRenderer.invoke("packs:remove", String(id)),
      addItems: (id, itemIds) => ipcRenderer.invoke("packs:add-items", String(id), itemIds),
      removeItem: (id, itemId) => ipcRenderer.invoke("packs:remove-item", String(id), String(itemId)),
      setChecklist: (id, checklist) => ipcRenderer.invoke("packs:checklist", String(id), checklist),
      addFiles: (id) => ipcRenderer.invoke("packs:add-files", String(id)),
      exportFile: (id) => ipcRenderer.invoke("packs:export", String(id)),
      importFile: () => ipcRenderer.invoke("packs:import"),
      createSample: () => ipcRenderer.invoke("packs:sample"),
      removeSample: (id) => ipcRenderer.invoke("packs:remove-sample", String(id)),
      dropMissing: (id) => ipcRenderer.invoke("packs:drop-missing", String(id)),
      openTrip: (id) => ipcRenderer.invoke("packs:open-trip", String(id)),
      onChanged: on("data:changed"),
    },
    // saving open tabs into a trip pack (never in a private tab or private mode)
    capture: {
      tabs: () => ipcRenderer.invoke("capture:tabs"),
      status: () => ipcRenderer.invoke("capture:status").catch(() => null),
      start: (packId, tabIds) => ipcRenderer.invoke("capture:start", String(packId), Array.isArray(tabIds) ? tabIds.map(String) : []),
      retry: () => ipcRenderer.invoke("capture:retry"),
      cancel: () => ipcRenderer.invoke("capture:cancel"),
      dismiss: () => ipcRenderer.invoke("capture:dismiss"),
      onChanged: on("capture:changed"),
    },
    downloads: {
      get: () => ipcRenderer.invoke("downloads:get"),
      cancel: (id) => ipcRenderer.send("downloads:cancel", String(id)),
      pause: (id) => ipcRenderer.send("downloads:pause", String(id)),
      resume: (id) => ipcRenderer.send("downloads:resume", String(id)),
      retry: (id) => ipcRenderer.send("downloads:retry", String(id)),
      folder: () => ipcRenderer.invoke("downloads:folder"),
      chooseFolder: () => ipcRenderer.invoke("downloads:choose-folder"),
      open: (id) => ipcRenderer.send("downloads:open", String(id)),
      show: (id) => ipcRenderer.send("downloads:show", String(id)),
      clear: () => ipcRenderer.send("downloads:clear"),
      onChanged: on("downloads:changed"),
    },
    history: {
      get: () => ipcRenderer.invoke("history:get"),
      add: (query) => ipcRenderer.invoke("history:add", String(query)),
      clear: () => ipcRenderer.invoke("history:clear"),
      visits: () => ipcRenderer.invoke("history:visits"),
      removeVisit: (url) => ipcRenderer.invoke("history:remove-visit", String(url)),
      onChanged: on("data:changed"),
    },
    backup: {
      create: () => ipcRenderer.invoke("backup:create"),
      choose: () => ipcRenderer.invoke("backup:choose"),
      restore: (token) => ipcRenderer.invoke("backup:restore", String(token)),
    },
    favorites: {
      get: () => ipcRenderer.invoke("favorites:get"),
      set: (list) => ipcRenderer.invoke("favorites:set", list),
    },
    bookmarks: {
      get: () => ipcRenderer.invoke("bookmarks:get"),
      toggle: (bookmark) => ipcRenderer.invoke("bookmarks:toggle", bookmark),
      update: (url, patch) => ipcRenderer.invoke("bookmarks:update", String(url), patch),
      importFile: () => ipcRenderer.invoke("bookmarks:import"),
      exportFile: () => ipcRenderer.invoke("bookmarks:export"),
      onChanged: on("data:changed"),
    },
    // fjord atlas: only on fjord://atlas (the main process also checks the page, the tab and the mode)
    ...(window.location.hostname === "atlas"
      ? {
          atlas: {
            gate: () => ipcRenderer.invoke("atlas:gate"),
            enterOffroad: () => ipcRenderer.invoke("atlas:enter-offroad"),
            openNormal: () => ipcRenderer.invoke("atlas:open-normal"),
            status: () => ipcRenderer.invoke("atlas:status"),
            connection: () => ipcRenderer.invoke("atlas:connection"),
            overview: (offset, length) => ipcRenderer.invoke("atlas:overview", Number(offset), Number(length)),
            existing: (request) => ipcRenderer.invoke("atlas:existing", atlasRequest(request)),
            estimate: (request) => ipcRenderer.invoke("atlas:estimate", atlasRequest(request)),
            start: (request) => ipcRenderer.invoke("atlas:start", atlasRequest(request)),
            cancel: () => ipcRenderer.invoke("atlas:cancel"),
            dismiss: () => ipcRenderer.invoke("atlas:dismiss"),
            onChanged: on("atlas:changed"),
          },
        }
      : {}),
    suggestionsOverlay: {
      onData: on("suggestions:data"),
      ready: () => ipcRenderer.send("suggestions:ready"),
      pick: (index) => ipcRenderer.send("suggestions:pick", Number(index)),
      hover: (index) => ipcRenderer.send("suggestions:hover", Number(index)),
      size: (height) => ipcRenderer.send("suggestions:size", Number(height)),
    },
  });
}
