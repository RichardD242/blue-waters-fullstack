// Fetches the map extractor Fjord Atlas uses (go-pmtiles, BSD-3-Clause) into atlas/bin/.
// Pinned: the release zip and the program inside it must match the sha-256 sums in
// atlas/sources.json, or nothing is written. Run before packaging: node scripts/fetch-atlas-tools.cjs
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const { extractor } = JSON.parse(fs.readFileSync(path.join(root, "atlas", "sources.json"), "utf8"));
const binDir = path.join(root, "atlas", "bin");
const target = path.join(binDir, extractor.file);
const sha256 = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

async function main() {
  if (fs.existsSync(target) && sha256(target) === extractor.sha256 && fs.existsSync(path.join(binDir, "LICENSE-go-pmtiles.txt"))) {
    console.log(`${extractor.name} ${extractor.version} is already in place`);
    return;
  }
  if (!/^https:\/\/github\.com\/protomaps\/go-pmtiles\/releases\/download\//.test(extractor.release)) throw new Error("unexpected release address");
  const work = await fsp.mkdtemp(path.join(os.tmpdir(), "fjord-atlas-tools-"));
  try {
    const zip = path.join(work, "release.zip");
    const res = await fetch(extractor.release);
    if (!res.ok) throw new Error(`download failed: ${res.status}`);
    await fsp.writeFile(zip, Buffer.from(await res.arrayBuffer()));
    if (sha256(zip) !== extractor.releaseSha256) throw new Error("the release zip doesn't match its pinned checksum");
    const out = path.join(work, "out");
    await fsp.mkdir(out);
    // windows 10+ ships bsdtar, which reads zip files (named by its full path: other tars on PATH
    // can't). no shell, fixed arguments
    const tar = process.platform === "win32" ? path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe") : "tar";
    execFileSync(tar, ["-xf", zip, "-C", out], { stdio: "inherit" });
    const exe = path.join(out, extractor.file);
    if (sha256(exe) !== extractor.sha256) throw new Error("the extracted program doesn't match its pinned checksum");
    await fsp.mkdir(binDir, { recursive: true });
    await fsp.copyFile(exe, target);
    await fsp.copyFile(path.join(out, "LICENSE"), path.join(binDir, "LICENSE-go-pmtiles.txt"));
    console.log(`${extractor.name} ${extractor.version} verified and placed in atlas/bin`);
  } finally {
    await fsp.rm(work, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
