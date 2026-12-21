const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electron", {
  isElectron: true,
  search: (query, options) =>
    ipcRenderer.invoke("search", String(query), { cache: options?.cache !== false }).catch(() => ({ status: "error", results: [] })),
  suggest: (query) => ipcRenderer.invoke("suggest", String(query)).catch(() => []),
  clearSession: (name) => ipcRenderer.invoke("session:clear", String(name)).catch(() => false),
  offline: {
    list: () => ipcRenderer.invoke("offline:list").catch(() => []),
    save: (webContentsId) =>
      ipcRenderer.invoke("offline:save", Number(webContentsId)).catch(() => ({ ok: false, error: "could not save this page" })),
    remove: (id) => ipcRenderer.invoke("offline:remove", String(id)).catch(() => false),
  },
});
