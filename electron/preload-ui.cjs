// Preload for the main window ("chrome"): tab bar, toolbar, address bar, full-window screens.
const { contextBridge, ipcRenderer } = require("electron");

const on = (channel) => (callback) => {
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld("electron", {
  isElectron: true,
  context: "window",
  app: {
    get: () => ipcRenderer.invoke("app:get"),
    set: (patch) => ipcRenderer.invoke("app:set", patch),
    lock: () => ipcRenderer.invoke("app:lock"),
    unlock: (pin) => ipcRenderer.invoke("app:unlock", String(pin)),
    setPasscode: (pin) => ipcRenderer.invoke("app:set-passcode", String(pin)),
    removePasscode: () => ipcRenderer.invoke("app:remove-passcode"),
    clearAll: () => ipcRenderer.invoke("app:clear-all"),
    migrate: (data) => ipcRenderer.invoke("app:migrate", data),
    onChanged: on("app:changed"),
  },
  ui: {
    setScreen: (screen) => ipcRenderer.send("ui:screen", String(screen)),
    onFocusAddress: on("ui:focus-address"),
    onFind: on("ui:find"),
    onSaving: on("ui:saving"),
    onSaved: on("ui:saved"),
    onNotice: on("ui:notice"),
    onSaveMenu: on("ui:save-menu"),
  },
  find: {
    query: (text, options) => ipcRenderer.send("find:query", String(text), options ?? {}),
    stop: () => ipcRenderer.send("find:stop"),
    onResult: on("find:result"),
  },
  tabs: {
    get: () => ipcRenderer.invoke("tabs:get"),
    showPage: (url) => ipcRenderer.send("tabs:show-page", String(url)),
    create: (options) => ipcRenderer.send("tabs:create", options ?? {}),
    close: (id) => ipcRenderer.send("tabs:close", String(id)),
    activate: (id) => ipcRenderer.send("tabs:activate", String(id)),
    navigate: (url) => ipcRenderer.send("tabs:navigate", String(url)),
    back: () => ipcRenderer.send("tabs:back"),
    forward: () => ipcRenderer.send("tabs:forward"),
    reload: () => ipcRenderer.send("tabs:reload"),
    stop: () => ipcRenderer.send("tabs:stop"),
    setBounds: (rect) => ipcRenderer.send("tabs:bounds", rect),
    saveOffline: (packId) => ipcRenderer.invoke("tabs:save-offline", packId ?? null),
    reopen: () => ipcRenderer.send("tabs:reopen"),
    move: (id, index) => ipcRenderer.send("tabs:move", String(id), Number(index)),
    pin: (id, pinned) => ipcRenderer.send("tabs:pin", String(id), Boolean(pinned)),
    duplicate: (id) => ipcRenderer.send("tabs:duplicate", String(id)),
    mute: (id, muted) => ipcRenderer.send("tabs:mute", String(id), Boolean(muted)),
    menu: (id) => ipcRenderer.send("tabs:menu", String(id)),
    zoom: (delta) => ipcRenderer.send("tabs:zoom", Number(delta)),
    onState: on("tabs:state"),
  },
  suggestionsOverlay: {
    show: (data, rect) => ipcRenderer.send("suggestions:show", data, rect),
    hide: () => ipcRenderer.send("suggestions:hide"),
    onPicked: on("suggestions:picked"),
    onHovered: on("suggestions:hovered"),
    onDismiss: on("suggestions:dismiss"),
  },
  // every search box goes through here: website, web search or search on this device
  searchDispatch: (text, scope) => ipcRenderer.invoke("search:dispatch", String(text), scope ?? "auto"),
  suggest: (query) => ipcRenderer.invoke("suggest", String(query)).catch(() => []),
  openSuggestion: (item) => ipcRenderer.invoke("suggestion:open", item),
  site: {
    info: () => ipcRenderer.invoke("site:info"),
    setPermission: (name, state) => ipcRenderer.invoke("site:set-permission", String(name), String(state)),
  },
  chrome: {
    profiles: () => ipcRenderer.invoke("chrome:profiles"),
    importData: (options) => ipcRenderer.invoke("chrome:import", options),
  },
  clearData: (what) => ipcRenderer.invoke("data:clear", what),
  bookmarks: {
    get: () => ipcRenderer.invoke("bookmarks:get"),
    toggle: (bookmark) => ipcRenderer.invoke("bookmarks:toggle", bookmark),
    onChanged: on("data:changed"),
  },
  packs: {
    names: () => ipcRenderer.invoke("packs:names"),
    onChanged: on("data:changed"),
  },
  downloads: {
    get: () => ipcRenderer.invoke("downloads:get"),
    cancel: (id) => ipcRenderer.send("downloads:cancel", String(id)),
    pause: (id) => ipcRenderer.send("downloads:pause", String(id)),
    resume: (id) => ipcRenderer.send("downloads:resume", String(id)),
    retry: (id) => ipcRenderer.send("downloads:retry", String(id)),
    clear: () => ipcRenderer.send("downloads:clear"),
    open: (id) => ipcRenderer.send("downloads:open", String(id)),
    show: (id) => ipcRenderer.send("downloads:show", String(id)),
    onChanged: on("downloads:changed"),
  },
  history: {
    get: () => ipcRenderer.invoke("history:get"),
    add: (query) => ipcRenderer.invoke("history:add", String(query)),
    clear: () => ipcRenderer.invoke("history:clear"),
    onChanged: on("data:changed"),
  },
});
