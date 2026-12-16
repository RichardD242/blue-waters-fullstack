const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("blueWaters", {
  isElectron: true,
  search: async (body) => ipcRenderer.invoke("tavily:search", body),
});
