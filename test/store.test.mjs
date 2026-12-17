// The Chrome Web Store package (node build.mjs --store): dist/ as built, with the manifest's key removed, the icons in it.
// dist/ itself keeps the key, so the unpacked extension's id stays ahneioplljplfgpacmmnjeeepniilleb.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DIST = path.join(ROOT, "dist");
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
execFileSync(process.execPath, ["build.mjs", "--store"], { cwd: ROOT, stdio: "pipe" });
const zip = unzip(fs.readFileSync(path.join(ROOT, `priors-extension-${manifest.version}-store.zip`)));

/** The entries of a zip archive, { name: bytes }, read through its central directory (stored or deflated). */
function unzip(buf) {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(end >= 0, "an end of central directory");
  const out = {};
  for (let i = 0, at = buf.readUInt32LE(end + 16), n = buf.readUInt16LE(end + 10); i < n; i++) {
    assert.equal(buf.readUInt32LE(at), 0x02014b50, "a central directory entry");
    const method = buf.readUInt16LE(at + 10), packed = buf.readUInt32LE(at + 20), nameLen = buf.readUInt16LE(at + 28);
    const name = buf.subarray(at + 46, at + 46 + nameLen).toString("utf8"), local = buf.readUInt32LE(at + 42);
    const from = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28), data = buf.subarray(from, from + packed);
    out[name] = method === 8 ? zlib.inflateRawSync(data) : Buffer.from(data);
    at += 46 + nameLen + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
  }
  return out;
}
const filesOf = (dir, sub = "") => fs.readdirSync(path.join(dir, sub), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? filesOf(dir, sub + e.name + "/") : [sub + e.name])).sort();

test("the store zip holds dist/'s files and nothing else, each the same bytes but the manifest", () => {
  assert.deepEqual(Object.keys(zip).sort(), filesOf(DIST));
  for (const f of filesOf(DIST)) if (f !== "manifest.json") assert.ok(zip[f].equals(fs.readFileSync(path.join(DIST, f))), f);
});

test("its manifest has no key, and is otherwise the manifest", () => {
  const store = JSON.parse(zip["manifest.json"].toString("utf8"));
  assert.equal("key" in store, false);
  const { key, ...rest } = manifest;
  assert.ok(key, "the repo's manifest keeps its key");
  assert.deepEqual(store, rest);
});

test("it has the icons its manifest names: PNGs of 16, 32, 48 and 128 px, the toolbar button's among them", () => {
  const store = JSON.parse(zip["manifest.json"].toString("utf8"));
  assert.deepEqual(Object.keys(store.icons), ["16", "32", "48", "128"]);
  for (const [size, rel] of [...Object.entries(store.icons), ...Object.entries(store.action.default_icon)]) {
    const b = zip[rel];
    assert.ok(b, rel + " is in the zip");
    assert.equal(b.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", rel + " is a PNG");
    assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [Number(size), Number(size)], rel);
  }
});

test("dist/ keeps the key: the unpacked extension's id does not change", () => {
  assert.equal(JSON.parse(fs.readFileSync(path.join(DIST, "manifest.json"), "utf8")).key, manifest.key);
});

test("no source maps and no local paths in the package", () => {
  for (const [name, data] of Object.entries(zip)) {
    assert.ok(!name.endsWith(".map"), name);
    const s = data.toString("latin1");
    assert.ok(!s.includes("sourceMappingURL"), name);
    assert.ok(!s.includes(ROOT), name);
  }
});
