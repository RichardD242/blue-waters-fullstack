const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electron", {
  isElectron: true,
  search: (query) => ipcRenderer.invoke("search", String(query)).catch(() => ({ status: "error", results: [] })),
  suggest: (query) => ipcRenderer.invoke("suggest", String(query)).catch(() => []),
});
