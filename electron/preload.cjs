const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electron", {
  isElectron: true,
  suggest: (query) => ipcRenderer.invoke("suggest", String(query)).catch(() => []),
});
