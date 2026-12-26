// Downloads through Chromium's own download mechanism (progress, cancel, finished files).
// Every session a tab can use is attached, so downloads work in every environment and mode.

const { app, shell } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { randomUUID } = require("node:crypto");

// where files go: { folder: string | null (null = the system's downloads folder), ask: boolean }
let preferences = () => ({ folder: null, ask: false });

function downloadFolder() {
  const chosen = preferences().folder;
  if (chosen) {
    try {
      if (fs.statSync(chosen).isDirectory()) return chosen;
    } catch {
      // the chosen folder is gone (unplugged drive, deleted): fall back to the downloads folder
    }
  }
  return app.getPath("downloads");
}

// paths given to downloads that are still running (two files with the same name at once get different names)
const reserved = new Set();

/** like chrome: straight into the downloads folder, "name (1).ext" when the name is taken */
function freePath(filename) {
  const folder = downloadFolder();
  fs.mkdirSync(folder, { recursive: true });
  const safe = path.basename(filename || "download").replace(/[<>:"/\\|?*\x00-\x1f]/g, "_") || "download";
  const ext = path.extname(safe);
  const stem = safe.slice(0, safe.length - ext.length);
  let candidate = path.join(folder, safe);
  for (let n = 1; reserved.has(candidate.toLowerCase()) || fs.existsSync(candidate) || fs.existsSync(`${candidate}.crdownload`); n++) {
    candidate = path.join(folder, `${stem} (${n})${ext}`);
  }
  return candidate;
}

const MAX_KEPT = 50;
const list = []; // newest first: { id, filename, url, state, paused, received, total, savePath, startedAt }
const items = new Map(); // id -> DownloadItem (only while it exists)
const sessions = new Map(); // id -> the session it came from, for "retry"
const owners = new Map(); // id -> webContents id of the tab that started it
const attached = new WeakSet();
let push = () => {};

function snapshot() {
  return list.map((d) => ({ ...d, private: /^private-/.test(d.partition) }));
}

function attach(ses, partition = "default") {
  if (attached.has(ses)) return;
  attached.add(ses);
  ses.on("will-download", (_event, item, contents) => {
    const target = freePath(item.getFilename());
    // "ask where to save": chromium shows the save dialog when no path is set
    if (preferences().ask) item.setSaveDialogOptions({ defaultPath: target });
    else {
      item.setSavePath(target);
      reserved.add(target.toLowerCase());
    }
    const entry = {
      id: randomUUID(),
      filename: item.getFilename(),
      url: item.getURL(),
      state: "progressing", // progressing | completed | cancelled | interrupted
      paused: false,
      received: 0,
      total: item.getTotalBytes(),
      savePath: item.getSavePath(),
      startedAt: Date.now(),
      partition,
    };
    list.unshift(entry);
    // entries that fall off the end of the list let go of their session as well
    for (const old of list.splice(MAX_KEPT)) if (!items.has(old.id)) sessions.delete(old.id);
    items.set(entry.id, item);
    sessions.set(entry.id, ses);
    if (contents && !contents.isDestroyed()) owners.set(entry.id, contents.id);
    push();

    let last = 0;
    item.on("updated", (_e, state) => {
      entry.state = state === "interrupted" ? "interrupted" : "progressing";
      entry.paused = item.isPaused();
      entry.canResume = item.canResume();
      entry.received = item.getReceivedBytes();
      entry.total = item.getTotalBytes();
      entry.savePath = item.getSavePath();
      if (entry.savePath) entry.filename = path.basename(entry.savePath);
      // no more than a few updates a second
      if (Date.now() - last > 250) {
        last = Date.now();
        push();
      }
    });
    item.once("done", (_e, state) => {
      entry.state = state; // completed | cancelled | interrupted
      entry.paused = false;
      entry.received = item.getReceivedBytes();
      entry.savePath = item.getSavePath();
      // cancelled in the save dialog: nothing was saved anywhere
      if (state === "cancelled" && !entry.savePath) entry.savePath = "";
      items.delete(entry.id);
      owners.delete(entry.id);
      reserved.delete(target.toLowerCase());
      if (entry.forget || !list.includes(entry)) sessions.delete(entry.id);
      // (only this entry: if it already fell off the list, indexOf is -1 and nothing else may go)
      if (entry.forget && list.includes(entry)) list.splice(list.indexOf(entry), 1);
      push();
    });
  });
}

function cancel(id) {
  items.get(id)?.cancel();
}

function pause(id) {
  const item = items.get(id);
  if (item && !item.isPaused()) item.pause();
}

function resume(id) {
  const item = items.get(id);
  if (item?.canResume()) item.resume();
}

/** a failed or cancelled download starts again from the same address (the old entry goes) */
function retry(id) {
  const entry = list.find((d) => d.id === id);
  const ses = sessions.get(id);
  if (!entry || !ses || entry.state === "progressing" || entry.state === "completed") return false;
  list.splice(list.indexOf(entry), 1);
  sessions.delete(id);
  ses.downloadURL(entry.url);
  push();
  return true;
}

/** is a tab still downloading something? (such tabs are never put to sleep) */
function busyFor(contents) {
  for (const [id, owner] of owners) if (owner === contents.id && items.has(id)) return true;
  return false;
}

function open(id) {
  const entry = list.find((d) => d.id === id && d.state === "completed");
  if (entry?.savePath) shell.openPath(entry.savePath);
}

function showInFolder(id) {
  const entry = list.find((d) => d.id === id);
  if (entry?.savePath) shell.showItemInFolder(entry.savePath);
}

/** a private session ended: its downloads leave the list (the files you downloaded stay on disk) */
function forgetPartition(partition) {
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].partition !== partition) continue;
    sessions.delete(list[i].id);
    if (list[i].state === "progressing") list[i].forget = true;
    else list.splice(i, 1);
  }
  push();
}

function clearFinished() {
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].state === "progressing") continue;
    sessions.delete(list[i].id);
    list.splice(i, 1);
  }
  push();
}

module.exports = {
  attach,
  forgetPartition,
  snapshot,
  cancel,
  pause,
  resume,
  retry,
  busyFor,
  open,
  showInFolder,
  clearFinished,
  downloadFolder,
  setPreferences: (fn) => (preferences = fn),
  onChange: (fn) => (push = fn),
};
