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
      onChanged: on("data:changed"),
    },
    downloads: {
      get: () => ipcRenderer.invoke("downloads:get"),
      cancel: (id) => ipcRenderer.send("downloads:cancel", String(id)),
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
    bookmarks: {
      get: () => ipcRenderer.invoke("bookmarks:get"),
      toggle: (bookmark) => ipcRenderer.invoke("bookmarks:toggle", bookmark),
      update: (url, patch) => ipcRenderer.invoke("bookmarks:update", String(url), patch),
      importFile: () => ipcRenderer.invoke("bookmarks:import"),
      exportFile: () => ipcRenderer.invoke("bookmarks:export"),
      onChanged: on("data:changed"),
    },
    suggestionsOverlay: {
      onData: on("suggestions:data"),
      ready: () => ipcRenderer.send("suggestions:ready"),
      pick: (index) => ipcRenderer.send("suggestions:pick", Number(index)),
      hover: (index) => ipcRenderer.send("suggestions:hover", Number(index)),
      size: (height) => ipcRenderer.send("suggestions:size", Number(height)),
    },
  });
}
