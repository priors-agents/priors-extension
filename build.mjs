#!/usr/bin/env node
// Builds the unpacked extension into dist/: the service worker and the panel's script bundled by esbuild (MV3 runs no
// remote code, so @priors/x402's check is bundled in; nothing is minified), the panel's page and style, the icons and the
// manifest copied. dist/ keeps the manifest's key, so the unpacked id stays ahneioplljplfgpacmmnjeeepniilleb.
// With --zip, also priors-extension-<version>.zip of dist/, for "Load unpacked" after unzipping.
// With --store, also priors-extension-<version>-store.zip: dist/ with the manifest's key removed, the package the Chrome
// Web Store takes (the store gives the item its own id).
//   node build.mjs [--zip] [--store]
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(ROOT, "src"), OUT = path.join(ROOT, "dist");

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
await build({
  entryPoints: { background: path.join(SRC, "background.js"), panel: path.join(SRC, "panel.js") },
  bundle: true, format: "esm", platform: "browser", target: "chrome116", outdir: OUT,
  minify: false, legalComments: "inline", charset: "utf8", logLevel: "warning",
});
for (const f of ["panel.html", "panel.css"]) fs.copyFileSync(path.join(SRC, f), path.join(OUT, f));
fs.copyFileSync(path.join(ROOT, "manifest.json"), path.join(OUT, "manifest.json"));
fs.copyFileSync(path.join(ROOT, "LICENSE"), path.join(OUT, "LICENSE"));
fs.cpSync(path.join(ROOT, "icons"), path.join(OUT, "icons"), { recursive: true });

const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
const written = [];
if (process.argv.includes("--zip")) {
  const zip = path.join(ROOT, `priors-extension-${version}.zip`);
  fs.writeFileSync(zip, zipOf(filesOf(OUT)));
  written.push(path.basename(zip));
}
if (process.argv.includes("--store")) {
  const zip = path.join(ROOT, `priors-extension-${version}-store.zip`);
  fs.writeFileSync(zip, zipOf(filesOf(OUT).map(([name, data]) => [name, name === "manifest.json" ? storeManifest(data) : data])));
  written.push(path.basename(zip));
}
console.log(written.length ? `dist/ built; ${written.join(", ")} written` : "dist/ built");

/** Every file under `dir` as [path relative to it, with "/", bytes], sorted by path. */
function filesOf(dir, sub = "") {
  return fs.readdirSync(path.join(dir, sub), { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? filesOf(dir, sub + e.name + "/") : [[sub + e.name, fs.readFileSync(path.join(dir, sub, e.name))]]))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

/** The store's manifest: the same, without the key (the store gives the item its own id). */
function storeManifest(bytes) {
  const m = JSON.parse(bytes.toString("utf8"));
  delete m.key;
  return Buffer.from(JSON.stringify(m, null, 2) + "\n", "utf8");
}

/** A zip archive (deflate) of [name, bytes] entries, with a fixed date so the same files make the same bytes. */
function zipOf(entries) {
  const local = [], central = [];
  let offset = 0;
  const DOS_TIME = 0, DOS_DATE = (2026 - 1980) << 9 | 1 << 5 | 1;
  for (const [name, data] of entries) {
    const n = Buffer.from(name, "utf8"), packed = zlib.deflateRawSync(data, { level: 9 }), crc = zlib.crc32(data);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8);
    h.writeUInt16LE(DOS_TIME, 10); h.writeUInt16LE(DOS_DATE, 12); h.writeUInt32LE(crc >>> 0, 14);
    h.writeUInt32LE(packed.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26); h.writeUInt16LE(0, 28);
    local.push(h, n, packed);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10);
    c.writeUInt16LE(DOS_TIME, 12); c.writeUInt16LE(DOS_DATE, 14); c.writeUInt32LE(crc >>> 0, 16);
    c.writeUInt32LE(packed.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(offset, 42);
    central.push(c, n);
    offset += h.length + n.length + packed.length;
  }
  const size = central.reduce((s, b) => s + b.length, 0), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(size, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, ...central, end]);
}
