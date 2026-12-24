// Downloads through Chromium's own download mechanism (progress, cancel, finished files).
// Every session a tab can use is attached, so downloads work in every environment and mode.

const { app, shell } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { randomUUID } = require("node:crypto");

/** like chrome: straight into the downloads folder, "name (1).ext" when the name is taken */
function freePath(filename) {
  const folder = app.getPath("downloads");
  fs.mkdirSync(folder, { recursive: true });
  const safe = path.basename(filename || "download").replace(/[<>:"/\\|?*\x00-\x1f]/g, "_") || "download";
  const ext = path.extname(safe);
  const stem = safe.slice(0, safe.length - ext.length);
  let candidate = path.join(folder, safe);
  for (let n = 1; fs.existsSync(candidate) || fs.existsSync(`${candidate}.crdownload`); n++) {
    candidate = path.join(folder, `${stem} (${n})${ext}`);
  }
  return candidate;
}

const MAX_KEPT = 50;
const list = []; // newest first: { id, filename, url, state, received, total, savePath, startedAt }
const items = new Map(); // id -> DownloadItem (only while it exists)
const attached = new WeakSet();
let push = () => {};

function snapshot() {
  return list.map((d) => ({ ...d }));
}

function attach(ses, partition = "default") {
  if (attached.has(ses)) return;
  attached.add(ses);
  ses.on("will-download", (_event, item) => {
    item.setSavePath(freePath(item.getFilename()));
    const entry = {
      id: randomUUID(),
      filename: item.getFilename(),
      url: item.getURL(),
      state: "progressing", // progressing | completed | cancelled | interrupted
      received: 0,
      total: item.getTotalBytes(),
      savePath: item.getSavePath(),
      startedAt: Date.now(),
      partition,
    };
    list.unshift(entry);
    list.splice(MAX_KEPT);
    items.set(entry.id, item);
    push();

    let last = 0;
    item.on("updated", (_e, state) => {
      entry.state = state === "interrupted" ? "interrupted" : "progressing";
      entry.received = item.getReceivedBytes();
      entry.total = item.getTotalBytes();
      entry.savePath = item.getSavePath();
      // no more than a few updates a second
      if (Date.now() - last > 250) {
        last = Date.now();
        push();
      }
    });
    item.once("done", (_e, state) => {
      entry.state = state; // completed | cancelled | interrupted
      entry.received = item.getReceivedBytes();
      entry.savePath = item.getSavePath();
      items.delete(entry.id);
      if (entry.forget) list.splice(list.indexOf(entry), 1);
      push();
    });
  });
}

function cancel(id) {
  items.get(id)?.cancel();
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
    if (list[i].state === "progressing") list[i].forget = true;
    else list.splice(i, 1);
  }
  push();
}

function clearFinished() {
  for (let i = list.length - 1; i >= 0; i--) if (list[i].state !== "progressing") list.splice(i, 1);
  push();
}

module.exports = { attach, forgetPartition, snapshot, cancel, open, showInFolder, clearFinished, onChange: (fn) => (push = fn) };
