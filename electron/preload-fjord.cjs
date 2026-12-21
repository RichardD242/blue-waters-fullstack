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
    search: (query, options) =>
      ipcRenderer
        .invoke("search", String(query), { cache: options?.cache !== false })
        .catch(() => ({ status: "error", results: [] })),
    suggest: (query) => ipcRenderer.invoke("suggest", String(query)).catch(() => []),
    searchSettings: {
      get: () => ipcRenderer.invoke("search-settings:get"),
      set: (patch) => ipcRenderer.invoke("search-settings:set", patch).catch(() => ({ ok: false, error: "couldn't save" })),
      test: (provider) => ipcRenderer.invoke("search-settings:test", provider).catch(() => ({ ok: false, message: "didn't work" })),
    },
    offline: {
      list: () => ipcRenderer.invoke("offline:list").catch(() => []),
      remove: (id) => ipcRenderer.invoke("offline:remove", String(id)).catch(() => false),
    },
    history: {
      get: () => ipcRenderer.invoke("history:get"),
      add: (query) => ipcRenderer.invoke("history:add", String(query)),
      clear: () => ipcRenderer.invoke("history:clear"),
      onChanged: on("data:changed"),
    },
    bookmarks: {
      get: () => ipcRenderer.invoke("bookmarks:get"),
      toggle: (bookmark) => ipcRenderer.invoke("bookmarks:toggle", bookmark),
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
