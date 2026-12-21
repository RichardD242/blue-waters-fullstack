const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electron", {
  isElectron: true,
  search: (query, options) =>
    ipcRenderer.invoke("search", String(query), { cache: options?.cache !== false }).catch(() => ({ status: "error", results: [] })),
  searchSettings: {
    get: () => ipcRenderer.invoke("search-settings:get"),
    set: (patch) => ipcRenderer.invoke("search-settings:set", patch).catch(() => ({ ok: false, error: "couldn't save" })),
    test: (provider) => ipcRenderer.invoke("search-settings:test", provider).catch(() => ({ ok: false, message: "didn't work" })),
  },
  suggest: (query) => ipcRenderer.invoke("suggest", String(query)).catch(() => []),
  clearSession: (name) => ipcRenderer.invoke("session:clear", String(name)).catch(() => false),
  offline: {
    list: () => ipcRenderer.invoke("offline:list").catch(() => []),
    save: (webContentsId) =>
      ipcRenderer.invoke("offline:save", Number(webContentsId)).catch(() => ({ ok: false, error: "could not save this page" })),
    remove: (id) => ipcRenderer.invoke("offline:remove", String(id)).catch(() => false),
  },
});
