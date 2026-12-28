// Fjord Atlas: make an offline map of an area the user picks (offroad mode only).
//
// - the source is a fixed, configured archive (atlas/sources.json): the protomaps basemap of
//   openstreetmap on source cooperative, read in byte ranges. or a protomaps map already in the
//   library, so a smaller map can be cut from it with no connection. never a url from a page
// - the work is done by go-pmtiles ("pmtiles extract"), shipped with the app, checked against its
//   pinned sha-256 before it runs. it runs as its own process with a fixed path, an argument list and
//   no shell. pages only ever send an area, a detail level, a name and a source id
// - before anything is downloaded the source must answer a byte-range request with 206 and a real
//   pmtiles v3 header. a server that would send the whole archive (135 GB) is refused, not followed
// - every result goes to a private work folder, is checked (pmtiles verify, the app's own map reader,
//   sampled tiles) and only then copied into the library. failures, cancels and crashes leave nothing
//   behind; the work folder is cleared at startup
const { app, net } = require("electron");
const { spawn } = require("node:child_process");
const dns = require("node:dns/promises");
const ipNet = require("node:net");
const path = require("node:path");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const crypto = require("node:crypto");
const { promisify } = require("node:util");
const gunzip = promisify(require("node:zlib").gunzip);
const library = require("./library.cjs");
const pmtilesFile = require("./pmtiles-file.cjs");
const tileCheck = require("./tile-check.cjs");

const DRY_RUN_MS = 90_000;
const STALL_MS = 120_000;
const JOB_MS = 45 * 60_000;
const VERIFY_MS = 60_000;
const PREFLIGHT_MS = 15_000;
const MAX_LAT = 85.0511;
const MIN_SIDE_KM = 0.2;
const THREADS = 2;

// ---------- configuration ----------

function resourceDir() {
  if (process.env.FJORD_ATLAS_DIR) return path.resolve(process.env.FJORD_ATLAS_DIR);
  return app.isPackaged ? path.join(process.resourcesPath, "atlas") : path.resolve(__dirname, "..", "atlas");
}

const slugOk = (s) => typeof s === "string" && /^[a-z0-9-]{1,40}$/.test(s);

function validSource(s) {
  if (!s || !slugOk(s.id) || typeof s.name !== "string" || typeof s.url !== "string") return false;
  let url;
  try {
    url = new URL(s.url);
  } catch {
    return false;
  }
  return url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash && url.hostname === s.host && /\.pmtiles$/.test(url.pathname) && Number.isInteger(s.maxzoom);
}

let configCache = null;
function config() {
  if (configCache) return configCache;
  const base = JSON.parse(fs.readFileSync(path.join(resourceDir(), "sources.json"), "utf8"));
  // tests may point at other sources (an unreachable host, a server without ranges): same rules apply
  let sources = base.sources;
  if (process.env.FJORD_ATLAS_SOURCES) sources = JSON.parse(fs.readFileSync(path.resolve(process.env.FJORD_ATLAS_SOURCES), "utf8")).sources;
  configCache = {
    ...base,
    sources: (Array.isArray(sources) ? sources : []).filter(validSource),
  };
  return configCache;
}

const extractorPath = () => path.join(resourceDir(), "bin", config().extractor.file);
const overviewPath = () => path.join(resourceDir(), config().overview.file);
const workRoot = () => path.join(app.getPath("userData"), "atlas-work");

const sha256File = (file) =>
  new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    fs.createReadStream(file)
      .on("data", (d) => hash.update(d))
      .on("error", reject)
      .on("end", () => resolve(hash.digest("hex")));
  });

// checked once per run (and again if the file changes): a damaged or swapped program never runs
let extractorChecked = null; // { stamp, problem }

/** why the extractor can't be used, in words for the page, or "" */
async function extractorProblem() {
  const { file: name, sha256 } = config().extractor;
  const file = extractorPath();
  let st;
  try {
    st = await fsp.stat(file);
  } catch {
    return `the map maker (${name}) is missing from this copy of Fjord Ranger. antivirus software may have removed it. unzip or install Fjord Ranger again`;
  }
  const stamp = `${st.size}:${st.mtimeMs}`;
  if (extractorChecked?.stamp === stamp) return extractorChecked.problem;
  let sum;
  try {
    sum = await sha256File(file);
  } catch {
    return `the map maker (${name}) can't be read. antivirus software may be holding it back`; // not remembered: it may pass
  }
  const problem = sum === sha256 ? "" : `the map maker (${name}) isn't the one Fjord Ranger came with, so Atlas won't run it. unzip or install Fjord Ranger again`;
  extractorChecked = { stamp, problem };
  return problem;
}

/** the system didn't start the extractor: say what that means instead of "spawn UNKNOWN" */
function startProblem(error) {
  const { file: name } = config().extractor;
  if (error?.code === "ENOENT") return `the map maker (${name}) is missing from this copy of Fjord Ranger. unzip or install Fjord Ranger again`;
  if (["EMFILE", "ENOMEM", "EAGAIN"].includes(error?.code)) return "this computer is too busy to start the map maker. close something and try again";
  // smart app control, antivirus and company policies all end here (EPERM, EACCES or UNKNOWN)
  return process.platform === "win32"
    ? `Windows didn't let the map maker (${name}) start. it isn't code-signed, so Smart App Control, antivirus or a company policy can block it. maps you already have still work`
    : `the system didn't let the map maker (${name}) start. maps you already have still work`;
}

let overviewChecked = null;
async function overviewOk() {
  if (overviewChecked !== null) return overviewChecked;
  const o = config().overview;
  try {
    const st = await fsp.stat(overviewPath());
    overviewChecked = st.size === o.size && (await sha256File(overviewPath())) === o.sha256;
  } catch {
    overviewChecked = false;
  }
  return overviewChecked;
}

/** bounded reads of the bundled overview map, for the atlas page's map */
async function readOverview(offset, length) {
  const start = Number(offset);
  const count = Number(length);
  const size = config().overview.size;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(count) || start < 0 || count <= 0 || count > 8 * 1024 * 1024 || start >= size) throw new Error("bad range");
  if (!(await overviewOk())) throw new Error("the overview map is missing or damaged");
  return pmtilesFile.readRange(overviewPath(), start, Math.min(count, size - start));
}

// ---------- areas ----------

const KM_PER_DEG = 111.32;

function sizeKm([w, s, e, n]) {
  const mid = ((s + n) / 2) * (Math.PI / 180);
  return { width: (e - w) * KM_PER_DEG * Math.cos(mid), height: (n - s) * KM_PER_DEG };
}

const tileX = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
const tileY = (lat, z) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};

/** how many tiles the area has at its most detailed level */
function tilesAt([w, s, e, n], z) {
  const max = 2 ** z - 1;
  const x0 = Math.max(0, tileX(w, z)), x1 = Math.min(max, tileX(e, z));
  const y0 = Math.max(0, tileY(n, z)), y1 = Math.min(max, tileY(s, z));
  return (x1 - x0 + 1) * (y1 - y0 + 1);
}

/** a page's area, checked number by number. { bbox } or { error } */
function checkArea(bbox, detail) {
  if (!Array.isArray(bbox) || bbox.length !== 4) return { error: "choose an area first" };
  const box = bbox.map(Number);
  if (box.some((v) => !Number.isFinite(v))) return { error: "the area isn't valid" };
  const [w, s, e, n] = box.map((v) => Math.round(v * 1e6) / 1e6);
  if (w < -180 || e > 180 || s < -MAX_LAT || n > MAX_LAT) return { error: "the area must lie within the map of the world" };
  if (w >= e) return { error: "areas across the 180° line aren't supported. choose an area on one side of it" };
  if (s >= n) return { error: "the area isn't valid" };
  const km = sizeKm([w, s, e, n]);
  if (km.width < MIN_SIDE_KM || km.height < MIN_SIDE_KM) return { error: "the area is too small. make it at least 200 m across" };
  const limits = config().limits;
  const area = km.width * km.height;
  const maxArea = limits.maxAreaKm2[detail];
  if (area > maxArea) {
    return { error: `the area is too large for ${detail} detail: about ${Math.round(area).toLocaleString("en")} km², the limit is ${maxArea.toLocaleString("en")} km². make it smaller${detail === "detailed" ? " or choose standard detail" : ""}`, tooLarge: true };
  }
  const zoom = config().details[detail].maxzoom;
  const tiles = tilesAt([w, s, e, n], zoom);
  if (tiles > limits.maxTiles) return { error: "the area is too large for this detail level. make it smaller", tooLarge: true };
  return { bbox: [w, s, e, n], km, area, tiles };
}

// ---------- sources ----------

function isPrivateAddress(ip) {
  if (ipNet.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith("::ffff:")) return isPrivateAddress(v6.slice(7));
  return v6 === "::" || v6 === "::1" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe8") || v6.startsWith("fe9") || v6.startsWith("fea") || v6.startsWith("feb") || v6.startsWith("ff");
}

/** library maps an area can be cut from without a connection */
function localSources() {
  return library
    .list()
    .filter((i) => i.kind === "map" && i.fileType === "pmtiles" && i.available && i.meta?.schema === "protomaps-v4" && i.meta?.tileType === "mvt" && !i.meta?.error)
    .map((i) => ({ id: `library-${i.id}`, itemId: i.id, title: i.title, bounds: i.meta.bounds, maxzoom: i.meta.maxzoom, dataDate: i.meta.dataDate ?? "", attribution: i.meta.attribution ?? "", license: i.meta.license ?? "" }));
}

const contains = (outer, inner) => outer && inner[0] >= outer[0] - 1e-6 && inner[1] >= outer[1] - 1e-6 && inner[2] <= outer[2] + 1e-6 && inner[3] <= outer[3] + 1e-6;

/** what a page's source id means: { kind: "remote", source } | { kind: "local", local, file } | { error } */
async function resolveSource(sourceId, bbox, zoom) {
  if (typeof sourceId !== "string") return { error: "choose where the map comes from" };
  const remote = config().sources.find((s) => s.id === sourceId);
  if (remote) return { kind: "remote", source: remote };
  const local = localSources().find((l) => l.id === sourceId);
  if (!local) return { error: "this map source isn't available" };
  if (!contains(local.bounds, bbox)) return { error: `the area reaches beyond ${local.title}. choose an area inside it` };
  if (local.maxzoom < zoom) return { error: `${local.title} isn't detailed enough for this level` };
  const file = library.filePath(local.itemId);
  const header = await pmtilesFile.info(file);
  if (header.error || !header.clustered) return { error: `a map can't be cut from ${local.title}` };
  return { kind: "local", local, file };
}

/**
 * can the remote archive be read in parts? a 127-byte range must come back as 206 with a pmtiles v3
 * header (clustered, vector tiles). no redirects, no cookies, no private addresses. anything else
 * stops here, before the extractor sees the address
 */
const preflightCache = new Map(); // source id -> { at, result }
async function preflight(source, { fresh = false } = {}) {
  const cached = preflightCache.get(source.id);
  if (!fresh && cached && Date.now() - cached.at < 60_000) return cached.result;
  const result = await preflightNow(source);
  preflightCache.set(source.id, { at: Date.now(), result });
  return result;
}

async function preflightNow(source) {
  if (!net.isOnline()) return { ok: false, state: "offline", error: "you're offline. Atlas needs a connection to make a map from the online source" };
  try {
    const addresses = await dns.lookup(source.host, { all: true });
    if (!addresses.length || addresses.some((a) => isPrivateAddress(a.address))) return { ok: false, state: "refused", error: "the map source points to a local network address, so Atlas won't use it" };
  } catch {
    return { ok: false, state: "unreachable", error: "the map source can't be reached. check the connection and try again" };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PREFLIGHT_MS);
  const range = (from, to) =>
    net.fetch(source.url, {
      headers: { Range: `bytes=${from}-${to}` },
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      signal: controller.signal,
    });
  try {
    const res = await range(0, 126);
    if (res.status !== 206) {
      controller.abort(); // never read a full response: it could be the whole world
      if (res.status === 200) return { ok: false, state: "no-ranges", error: "the map source doesn't allow partial downloads right now, so Atlas stopped instead of downloading the whole world map" };
      return { ok: false, state: "provider", error: `the map source answered ${res.status}. try again later` };
    }
    const total = Number(String(res.headers.get("content-range") ?? "").match(/\/(\d+)$/)?.[1]);
    const head = Buffer.from(await res.arrayBuffer());
    if (head.length !== 127 || head.toString("latin1", 0, 7) !== "PMTiles" || head[7] !== 3) return { ok: false, state: "provider", error: "the map source didn't send a map archive" };
    if (head[96] !== 1 || head[99] !== 1) return { ok: false, state: "provider", error: "the map source's archive can't be cut into areas" };
    const etag = res.headers.get("etag") ?? "";
    const about = await aboutArchive(source, head, etag, range);
    // the address stays the same when the provider replaces the archive: check it's still our kind of map
    if (about.version && !about.version.startsWith(`${source.schema}.`)) return { ok: false, state: "provider", error: "the map source has moved to a newer kind of map that this version of Fjord Ranger can't draw" };
    return { ok: true, state: "online", total: Number.isFinite(total) ? total : null, etag, dataDate: about.dataDate };
  } catch (error) {
    // redirects are never followed (fetch refuses them, and so does this)
    if (/redirect/i.test(String(error?.message))) return { ok: false, state: "refused", error: "the map source sent Atlas somewhere else, so Atlas didn't follow it" };
    return { ok: false, state: "unreachable", error: controller.signal.aborted ? "the map source didn't answer in time. try again later" : "the map source can't be reached. check the connection and try again" };
  } finally {
    clearTimeout(timer);
  }
}

const MAX_METADATA = 512 * 1024;
const archiveInfo = new Map(); // source id -> { etag, version, dataDate }

/** the archive's own version and data date, from its metadata (a few kilobytes, read once per archive) */
async function aboutArchive(source, head, etag, range) {
  const known = archiveInfo.get(source.id);
  if (known && etag && known.etag === etag) return known;
  try {
    const offset = Number(head.readBigUInt64LE(24));
    const length = Number(head.readBigUInt64LE(32));
    if (!Number.isSafeInteger(offset) || !(length > 0) || length > MAX_METADATA) return {};
    const res = await range(offset, offset + length - 1);
    if (res.status !== 206) {
      res.body?.cancel().catch(() => {});
      return {};
    }
    const raw = Buffer.from(await res.arrayBuffer());
    const meta = JSON.parse((head[97] === 2 ? await gunzip(raw, { maxOutputLength: 8 * MAX_METADATA }) : raw).toString("utf8"));
    const date = String(meta["planetiler:osm:osmosisreplicationtime"] ?? "").slice(0, 10);
    const info = { etag, version: String(meta.version ?? ""), dataDate: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "" };
    archiveInfo.set(source.id, info);
    return info;
  } catch {
    return {}; // only information: the finished map is checked in full anyway
  }
}

// ---------- running the extractor ----------

// only what the program needs to run and reach the network; no tokens or keys from this environment
function childEnv() {
  const env = {};
  for (const key of ["SystemRoot", "SYSTEMROOT", "windir", "TEMP", "TMP", "HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "NO_PROXY", "no_proxy"]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  return env;
}

let running = null; // the child process of the current job

/** runs the extractor with an argument list; resolves { code, output } */
function runExtractor(args, { cwd, timeoutMs, onOutput }) {
  return new Promise((resolve, reject) => {
    const refused = (error) => reject(new Error(startProblem(error)));
    let child;
    try {
      child = spawn(extractorPath(), args, { cwd, env: childEnv(), shell: false, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    } catch (error) {
      return refused(error); // some refusals are thrown at once, others come as an "error" event
    }
    running = child;
    let output = "";
    let lastOutput = Date.now();
    let killedFor = "";
    const kill = (why) => {
      killedFor ||= why;
      child.kill();
    };
    const total = setTimeout(() => kill("timeout"), timeoutMs);
    const stall = setInterval(() => Date.now() - lastOutput > STALL_MS && kill("stalled"), 5_000);
    const take = (chunk) => {
      lastOutput = Date.now();
      const text = chunk.toString("utf8");
      output = (output + text).slice(-20_000);
      onOutput?.(text, kill);
    };
    child.stdout.on("data", take);
    child.stderr.on("data", take);
    child.on("error", (error) => {
      clearTimeout(total);
      clearInterval(stall);
      if (running === child) running = null;
      refused(error);
    });
    child.on("close", (code) => {
      clearTimeout(total);
      clearInterval(stall);
      if (running === child) running = null;
      resolve({ code, output, killedFor });
    });
    child.cancel = () => kill("cancelled");
  });
}

const UNITS = { B: 1, kB: 1e3, KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12 };
const bytesOf = (n, unit) => Math.round(Number(n) * (UNITS[unit] ?? NaN));

/** what went wrong, from the extractor's own words. local: it was reading a map on this computer */
function explain(output, killedFor, local) {
  if (killedFor === "timeout") return "making the map took too long and was stopped";
  if (killedFor === "stalled") return local ? "making the map stopped making progress and was ended" : "the download stopped making progress. check the connection and try again";
  if (killedFor === "oversized") return "the source sent more than expected, so Atlas stopped";
  if (/no space|disk full|not enough space/i.test(output)) return "the disk is full";
  if (local) return /EOF|gzip|invalid|corrupt/i.test(output) ? "the map it was cut from is damaged or incomplete. add that map to the library again, or use the online source" : "the map couldn't be made";
  // only the status the extractor names: its progress line is full of other numbers ("503 kB/2.1 MB")
  const status = Number(output.match(/HTTP error: (\d{3})/i)?.[1]);
  if (status === 429 || status >= 500) return "the map source is busy or unavailable. try again later";
  if (status) return "the map source refused the request";
  if (/no such host|connection refused|network is unreachable|i\/o timeout|connectex|dial tcp|EOF|connection reset|forcibly closed|wsarecv|proxyconnect|tls:|x509|timeout/i.test(output)) return "the connection to the map source was lost. nothing was saved. check the connection and try again";
  return "the map couldn't be made";
}

const percentOf = (text) => {
  const all = [...text.matchAll(/fetching chunks\s+(\d{1,3})%/g)];
  return all.length ? Math.min(100, Number(all[all.length - 1][1])) : null;
};

async function freeSpace(dir) {
  try {
    const s = await fsp.statfs(dir);
    return s.bavail * s.bsize;
  } catch {
    return Infinity;
  }
}

// ---------- jobs: one at a time ----------

let job = null;
let estimating = null; // { key, child }
let push = () => {};
const publicJob = () =>
  job && {
    id: job.id,
    state: job.state, // preparing | downloading | verifying | saving | saved | failed | cancelled
    percent: job.percent,
    name: job.request.name,
    bbox: job.request.bbox,
    detail: job.request.detail,
    sourceId: job.request.sourceId,
    packId: job.request.packId,
    estimate: job.estimate,
    error: job.error ?? "",
    tooLarge: Boolean(job.tooLarge),
    result: job.result ?? null,
  };

function update(patch) {
  if (!job) return;
  Object.assign(job, patch);
  push(publicJob());
}

const sameArea = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 2e-6);

/** is the whole file there, with readable tiles? (a damaged copy is no reason not to make the map again) */
async function intact(item, bbox) {
  try {
    const file = library.filePath(item.id);
    return fs.statSync(file).size === item.size && (await sampleTiles(file, bbox, item.meta.maxzoom)).ok;
  } catch {
    return false;
  }
}

/**
 * a map of exactly this area and detail that's already in the library, wherever it came from.
 * one that's already in the trip pack comes first. needs no connection and no extractor
 */
async function existingMap(bbox, maxzoom, pack) {
  const same = library
    .list()
    .filter((i) => i.kind === "map" && i.available && i.meta?.schema === "protomaps-v4" && !i.meta.error && i.meta.maxzoom === maxzoom)
    .filter((i) => {
      const area = i.meta.atlas?.bbox ?? i.meta.bounds;
      return Array.isArray(area) && area.length === 4 && sameArea(area, bbox);
    })
    .sort((a, b) => Number(Boolean(pack?.items.includes(b.id))) - Number(Boolean(pack?.items.includes(a.id))));
  for (const item of same) if (await intact(item, bbox)) return item;
  return null;
}

const existingInfo = (item) => ({ id: item.id, title: item.title, size: item.size, dataDate: item.meta?.dataDate ?? "" });

/** for the page: is this area, at this detail, already on this computer? */
async function existing(input, { packs } = {}) {
  if (!DETAILS.includes(input?.detail)) return null;
  const area = checkArea(input?.bbox, input.detail);
  if (area.error) return null;
  const item = await existingMap(area.bbox, config().details[input.detail].maxzoom, input.packId ? packs?.get(String(input.packId)) : null);
  return item ? existingInfo(item) : null;
}

function cleanName(name) {
  // eslint-disable-next-line no-control-regex
  const text = String(name ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return text || "Atlas map";
}

const DETAILS = ["standard", "detailed"];

/** checks a request from a page; { request } or { error } */
async function checkRequest(input) {
  const detail = DETAILS.includes(input?.detail) ? input.detail : null;
  if (!detail) return { error: "choose a detail level" };
  const area = checkArea(input?.bbox, detail);
  if (area.error) return area;
  const zoom = config().details[detail].maxzoom;
  const resolved = await resolveSource(input?.sourceId, area.bbox, zoom);
  if (resolved.error) return resolved;
  const maxzoom = resolved.kind === "remote" ? Math.min(zoom, resolved.source.maxzoom) : zoom;
  return { request: { bbox: area.bbox, detail, maxzoom, km: area.km, sourceId: input.sourceId, name: cleanName(input?.name), packId: typeof input?.packId === "string" && /^[a-z0-9-]{1,64}$/i.test(input.packId) ? input.packId : null }, resolved };
}

const argsFor = (input, output, request, extra = []) => ["extract", input, output, `--bbox=${request.bbox.join(",")}`, `--maxzoom=${request.maxzoom}`, `--download-threads=${THREADS}`, ...extra];

/** our own messages as they are; a system error (with a code and paths in it) in plain words */
function plainError(error) {
  if (error?.code === "ENOSPC") return "the disk is full";
  if (error?.code) return `the map couldn't be made: this computer reported ${error.code}`;
  return error?.message || "the map couldn't be made";
}

/** a real size for the area, from the source's own directories (pmtiles extract --dry-run) */
async function estimate(input, { packs } = {}) {
  // already here: nothing to work out, and nothing that needs a connection or the extractor
  const already = await existing(input, { packs });
  if (already) return { ok: false, existing: already, error: `this area is already saved as ${already.title}` };
  const checked = await checkRequest(input);
  if (checked.error) return { ok: false, error: checked.error, tooLarge: Boolean(checked.tooLarge) };
  const { request, resolved } = checked;
  const problem = await extractorProblem();
  if (problem) return { ok: false, error: problem };
  if (job && ["preparing", "downloading", "verifying", "saving"].includes(job.state)) return { ok: false, busy: true, error: "a map is being made right now" };
  if (resolved.kind === "remote") {
    const check = await preflight(resolved.source);
    if (!check.ok) return { ok: false, connection: check.state, error: check.error };
  }
  const key = JSON.stringify([request.bbox, request.maxzoom, request.sourceId]);
  estimating?.child?.cancel?.();
  const work = path.join(workRoot(), `estimate-${crypto.randomUUID()}`);
  await fsp.mkdir(work, { recursive: true });
  const mine = { key };
  estimating = mine;
  try {
    const source = resolved.kind === "remote" ? resolved.source.url : resolved.file;
    const pending = runExtractor(argsFor(source, path.join(work, "estimate.pmtiles"), request, ["--dry-run"]), { cwd: work, timeoutMs: DRY_RUN_MS });
    mine.child = running;
    const { code, output, killedFor } = await pending;
    if (killedFor === "cancelled") return { ok: false, superseded: true };
    if (code !== 0) return { ok: false, connection: resolved.kind === "remote" ? "unreachable" : undefined, error: explain(output, killedFor, resolved.kind === "local") };
    const size = output.match(/archive size of ([\d.]+) ([kKMGT]?B)/);
    const transfer = output.match(/transferred ([\d.]+) ([kKMGT]?B)/);
    const tiles = Number(output.match(/result tile entries (\d+)/)?.[1] ?? 0);
    if (!size) return { ok: false, error: "the size couldn't be worked out" };
    const bytes = bytesOf(size[1], size[2]);
    const download = transfer ? bytesOf(transfer[1], transfer[2]) : bytes;
    const limit = config().limits.maxBytes;
    return {
      ok: true,
      bytes,
      download: resolved.kind === "remote" ? download : 0,
      tiles,
      maxzoom: request.maxzoom,
      bbox: request.bbox,
      km: request.km,
      local: resolved.kind === "local",
      tooLarge: bytes > limit,
      limit,
      ...(bytes > limit ? { error: `this map would be about ${Math.round(bytes / 1e6)} MB, more than the ${Math.round(limit / 1e6)} MB a map can be. make the area smaller${request.detail === "detailed" ? " or choose standard detail" : ""}` } : {}),
    };
  } catch (error) {
    return { ok: false, error: plainError(error) };
  } finally {
    if (estimating === mine) estimating = null;
    await fsp.rm(work, { recursive: true, force: true }).catch(() => {});
  }
}

/** samples spread over the area at a few zoom levels; every one must be a real, readable tile */
async function sampleTiles(file, bbox, maxzoom) {
  const [w, s, e, n] = bbox;
  const points = [];
  for (const fx of [0.1, 0.5, 0.9]) for (const fy of [0.1, 0.5, 0.9]) points.push([w + (e - w) * fx, s + (n - s) * fy]);
  const zooms = [...new Set([maxzoom, Math.min(maxzoom, 12), 8, 4])];
  let checked = 0;
  for (const z of zooms) {
    for (const [lon, lat] of points) {
      const tile = await pmtilesFile.getTile(file, z, tileX(lon, z), tileY(lat, z));
      checked++;
      if (!tile.bytes) return { ok: false, checked, reason: tile.missing ? "missing" : "damaged" };
      if (tileCheck.vector(tile.bytes) !== "ok") return { ok: false, checked, reason: "damaged" };
    }
  }
  return { ok: true, checked };
}

/** the full check of a finished file, before it may become a library map */
async function verifyFile(file, request, work) {
  const st = await fsp.stat(file).catch(() => null);
  if (!st || st.size < 127) return "the map file wasn't written";
  if (st.size > config().limits.maxBytes * 1.1) return "the map file is larger than allowed";
  const verified = await runExtractor(["verify", file], { cwd: work, timeoutMs: VERIFY_MS });
  if (verified.code !== 0) return "the map file failed its integrity check";
  const info = await pmtilesFile.info(file);
  if (info.error) return info.error;
  if (info.schema !== "protomaps-v4" || info.tileType !== "mvt" || !info.clustered) return "the map file isn't the expected kind of map";
  if (info.maxzoom !== request.maxzoom) return "the map file doesn't have the requested detail";
  const b = info.bounds;
  if (!b || Math.abs(b[0] - request.bbox[0]) > 1e-3 || Math.abs(b[1] - request.bbox[1]) > 1e-3 || Math.abs(b[2] - request.bbox[2]) > 1e-3 || Math.abs(b[3] - request.bbox[3]) > 1e-3) {
    return "the map file covers a different area than requested";
  }
  const samples = await sampleTiles(file, request.bbox, request.maxzoom);
  if (!samples.ok) return samples.reason === "missing" ? "the map file is missing parts of the area" : "parts of the map file are damaged";
  return { info, samples: samples.checked };
}

const busy = () => Boolean(job && ["preparing", "downloading", "verifying", "saving"].includes(job.state));

/** make the map: preparing → downloading → verifying → saving → saved */
async function start(input, { packs } = {}) {
  if (job && ["preparing", "downloading", "verifying", "saving"].includes(job.state)) return { ok: false, error: "a map is being made right now" };
  const already = await existing(input, { packs });
  if (already) return { ok: false, existing: already, error: `this area is already saved as ${already.title}` };
  const checked = await checkRequest(input);
  if (checked.error) return { ok: false, error: checked.error, tooLarge: Boolean(checked.tooLarge) };
  const { request, resolved } = checked;
  if (busy()) return { ok: false, error: "a map is being made right now" }; // started from another tab meanwhile
  if (request.packId && !packs.get(request.packId)) return { ok: false, error: "the trip pack this map was meant for no longer exists" };
  estimating?.child?.cancel?.();

  job = { id: crypto.randomUUID(), state: "preparing", percent: null, request, estimate: Number(input?.estimate) > 0 ? Number(input.estimate) : null, cancelled: false };
  push(publicJob());
  const mine = job;
  run(mine, request, resolved, packs).catch(() => {});
  return { ok: true, id: mine.id };
}

async function run(mine, request, resolved, packs) {
  const work = path.join(workRoot(), `job-${mine.id}`);
  const output = path.join(work, "map.pmtiles");
  const stillMine = () => job === mine && !mine.cancelled;
  // the work folder goes before the final state is reported: "saved" or "failed" means nothing is left
  const cleanupWork = async () => {
    await pmtilesFile.close(output).catch(() => {});
    await fsp.rm(work, { recursive: true, force: true }).catch(() => {});
  };
  try {
    await fsp.mkdir(work, { recursive: true });
    const problem = await extractorProblem();
    if (problem) throw new Error(problem);
    let source;
    if (resolved.kind === "remote") {
      const check = await preflight(resolved.source, { fresh: true });
      if (!check.ok) throw Object.assign(new Error(check.error), { connection: check.state });
      source = resolved.source.url;
    } else source = resolved.file;
    if (!stillMine()) return { ok: false, cancelled: true };

    // room for the work file and the library copy, with a margin
    const expected = mine.estimate ?? config().limits.maxBytes;
    const reserve = Number(process.env.FJORD_ATLAS_RESERVE_BYTES) || 0;
    const need = expected * 2.2 + 100 * 1024 * 1024 + reserve;
    if ((await freeSpace(work)) < need) throw new Error(`there isn't enough free disk space. this map needs about ${Math.ceil(need / 1e6)} MB free`);

    update({ state: "downloading", percent: resolved.kind === "remote" ? 0 : null });
    let lastPush = 0;
    const pending = runExtractor(argsFor(source, output, request), {
      cwd: work,
      timeoutMs: JOB_MS,
      onOutput: (text, kill) => {
        if (!stillMine()) return;
        const total = [...text.matchAll(/\(\s*[\d.]+\s*[kKMGT]?B?\s*\/\s*([\d.]+)\s*([kKMGT]?B)/g)].pop();
        if (total && mine.estimate && bytesOf(total[1], total[2]) > mine.estimate * 1.5 + 5e6) kill("oversized");
        const p = percentOf(text);
        if (p !== null && resolved.kind === "remote" && Date.now() - lastPush > 300) {
          lastPush = Date.now();
          update({ percent: p });
        }
      },
    });
    mine.child = running;
    const ran = await pending;
    if (!stillMine() || ran.killedFor === "cancelled") return { ok: false, cancelled: true };
    if (ran.code !== 0) throw Object.assign(new Error(explain(ran.output, ran.killedFor, resolved.kind === "local")), resolved.kind === "remote" ? { connection: "unreachable" } : {});

    update({ state: "verifying", percent: null });
    const verified = await verifyFile(output, request, work);
    if (typeof verified === "string") throw new Error(verified);
    if (!stillMine()) return { ok: false, cancelled: true };

    update({ state: "saving" });
    const sha256 = await sha256File(output);
    await pmtilesFile.close(output);
    const item = await library.addFile(output, { title: request.name });
    if (!item) throw new Error("the map couldn't be added to the library");
    const stored = library.get(item.id);
    if (stored?.meta?.error) {
      await library.remove(item.id);
      throw new Error(stored.meta.error);
    }
    const info = verified.info;
    const provenance =
      resolved.kind === "remote"
        ? { sourceId: resolved.source.id, sourceName: resolved.source.name, provider: resolved.source.provider ?? "", sourceUrl: resolved.source.url }
        : { sourceId: "library", sourceName: `cut from ${resolved.local.title}`, provider: "this computer", fromItemId: resolved.local.itemId };
    library.setMeta(item.id, {
      sha256,
      dataDate: info.dataDate,
      license: resolved.kind === "remote" ? resolved.source.license ?? "" : resolved.local.license ?? "OpenStreetMap data: ODbL 1.0",
      atlas: {
        ...provenance,
        bbox: request.bbox,
        maxzoom: request.maxzoom,
        detail: request.detail,
        dataDate: info.dataDate,
        basemapVersion: info.basemapVersion,
        createdAt: new Date().toISOString(),
        extractor: `${config().extractor.name} ${config().extractor.version}`,
        tilesChecked: verified.samples,
      },
    });
    let packAdded = null;
    let packError = "";
    if (request.packId) {
      // the pack it was made for; if that fails, say so (the map is still saved)
      const pack = packs.addItems(request.packId, [item.id]);
      if (pack?.items.includes(item.id)) packAdded = { id: pack.id, name: pack.name };
      else packError = "the trip pack no longer exists, so the map is only in the library";
    }
    const saved = library.get(item.id);
    await cleanupWork();
    update({
      state: "saved",
      result: { itemId: item.id, title: saved.title, size: saved.size, dataDate: info.dataDate, bbox: info.bounds, minzoom: info.minzoom, maxzoom: info.maxzoom, attribution: info.attribution, sourceName: provenance.sourceName, packAdded, packError },
    });
    return { ok: true, item: saved };
  } catch (error) {
    await cleanupWork();
    if (!stillMine()) return { ok: false, cancelled: true };
    const message = plainError(error);
    update({ state: "failed", percent: null, error: message, connection: error.connection });
    return { ok: false, error: message };
  } finally {
    await cleanupWork();
    if (job === mine && mine.cancelled) update({ state: "cancelled", percent: null });
  }
}

/** stop the current job; its files are removed */
function cancel(reason = "") {
  estimating?.child?.cancel?.();
  if (!job || !["preparing", "downloading", "verifying", "saving"].includes(job.state)) return false;
  if (job.state === "saving") return false; // copying into the library: let it finish cleanly
  job.cancelled = true;
  job.cancelReason = reason;
  job.child?.cancel?.();
  update({ state: "cancelled", percent: null, error: reason });
  return true;
}

/** forget a finished, failed or cancelled job */
function dismiss() {
  if (job && !["preparing", "downloading", "verifying", "saving"].includes(job.state)) {
    job = null;
    push(null);
  }
}

/** what the atlas page needs to know before it draws anything */
async function status() {
  const cfg = config();
  const remote = cfg.sources[0] ?? null;
  const problem = await extractorProblem();
  return {
    extractor: !problem,
    extractorProblem: problem,
    overview: await overviewOk(),
    overviewInfo: { maxzoom: cfg.overview.maxzoom, dataDate: cfg.overview.dataDate, attribution: cfg.overview.attribution },
    online: net.isOnline(),
    sources: cfg.sources.map((s) => ({ id: s.id, name: s.name, provider: s.provider ?? "", dataDate: s.dataDate ?? "", attribution: s.attribution, license: s.license ?? "", maxzoom: s.maxzoom })),
    local: localSources().map((l) => ({ id: l.id, itemId: l.itemId, title: l.title, bounds: l.bounds, maxzoom: l.maxzoom, dataDate: l.dataDate })),
    defaultSource: remote?.id ?? null,
    details: Object.fromEntries(Object.entries(cfg.details).map(([k, v]) => [k, { maxzoom: v.maxzoom, maxAreaKm2: cfg.limits.maxAreaKm2[k] }])),
    maxBytes: cfg.limits.maxBytes,
    job: publicJob(),
  };
}

/** is the online source reachable right now? (for the page's connection line) */
async function connection() {
  const remote = config().sources[0];
  if (!remote) return { ok: false, state: "none", error: "no online map source is set up" };
  return preflight(remote, { fresh: true });
}

/** at startup: work files from an earlier run (a crash, a power cut) are removed */
async function cleanup() {
  await fsp.rm(workRoot(), { recursive: true, force: true }).catch(() => {});
}

/** before quitting: stop any running extractor */
function shutdown() {
  estimating?.child?.cancel?.();
  if (job?.child) job.child.cancel?.();
  running?.kill?.();
}

module.exports = {
  status,
  connection,
  existing,
  estimate,
  start,
  cancel,
  dismiss,
  cleanup,
  shutdown,
  readOverview,
  checkArea,
  isPrivateAddress,
  explain,
  // for tests: the same checks a finished file goes through
  checkFile: (file, request) => verifyFile(file, request, path.dirname(file)),
  busy,
  onChange: (fn) => (push = fn),
};
