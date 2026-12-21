// Offroad mode: save web pages to this computer and read them without internet.
// Each page is one .mhtml file in <userData>/offline, listed in index.json.

const { app } = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const { randomUUID } = require("node:crypto");
const { pathToFileURL, fileURLToPath } = require("node:url");

const dir = () => path.join(app.getPath("userData"), "offline");
const indexFile = () => path.join(dir(), "index.json");

async function readIndex() {
  try {
    const entries = JSON.parse(await fs.readFile(indexFile(), "utf8"));
    return Array.isArray(entries) ? entries : [];
  } catch {
    return [];
  }
}

async function writeIndex(entries) {
  await fs.mkdir(dir(), { recursive: true });
  await fs.writeFile(indexFile(), JSON.stringify(entries, null, 2));
}

const withFileUrl = (entry) => ({ ...entry, fileUrl: pathToFileURL(path.join(dir(), entry.file)).href });

async function list() {
  return (await readIndex()).map(withFileUrl);
}

/** is this file:// url one of our saved pages? (only those may be opened in a tab) */
function isOfflineFile(url) {
  if (!/^file:/i.test(String(url))) return false;
  try {
    const file = path.resolve(fileURLToPath(url));
    return path.dirname(file) === path.resolve(dir()) && file.endsWith(".mhtml");
  } catch {
    return false;
  }
}

/** save the page shown in a tab (its webContents, looked up by the tab manager) */
async function save(contents) {
  if (!contents || contents.isDestroyed()) return { ok: false, error: "no page to save" };
  const url = contents.getURL();
  if (!/^https?:\/\//i.test(url)) return { ok: false, error: "only web pages can be saved" };

  const id = randomUUID();
  const file = `${id}.mhtml`;
  await fs.mkdir(dir(), { recursive: true });
  try {
    await contents.savePage(path.join(dir(), file), "MHTML");
  } catch {
    return { ok: false, error: "could not save this page" };
  }
  const { size } = await fs.stat(path.join(dir(), file));
  const entry = { id, title: contents.getTitle() || url, url, file, size, savedAt: new Date().toISOString() };
  const entries = await readIndex();
  await writeIndex([entry, ...entries.filter((e) => e.url !== url)]);
  // a page saved again replaces the older copy
  for (const old of entries.filter((e) => e.url === url)) {
    await fs.rm(path.join(dir(), old.file), { force: true });
  }
  return { ok: true, entry: withFileUrl(entry) };
}

async function remove(id) {
  const entries = await readIndex();
  const entry = entries.find((e) => e.id === id);
  if (!entry) return false;
  await fs.rm(path.join(dir(), path.basename(entry.file)), { force: true });
  await writeIndex(entries.filter((e) => e.id !== id));
  return true;
}

module.exports = { list, save, remove, isOfflineFile };
