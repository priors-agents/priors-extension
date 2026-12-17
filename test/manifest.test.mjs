// The manifest asks for what v0 uses and nothing more: no proxy, no content scripts, no tabs, no access to every site at
// install; each seller's origin asked at first use; only Priors' two origins may message it; a fixed id from its key.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";

const m = JSON.parse(fs.readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));

test("Manifest V3, a module service worker, the side panel, the toolbar button", () => {
  assert.equal(m.manifest_version, 3);
  assert.deepEqual(m.background, { service_worker: "background.js", type: "module" });
  assert.deepEqual(m.side_panel, { default_path: "panel.html" });
  assert.ok(m.action && !m.action.default_popup, "the button opens the side panel");
  for (const f of ["background.js", "panel.js", "panel.html", "panel.css"]) assert.ok(fs.existsSync(new URL("../src/" + f, import.meta.url)), f);
});

test("permissions exactly: storage and sidePanel; host access to priors.trade alone (the check); each seller's https origin optional", () => {
  assert.deepEqual(m.permissions, ["storage", "sidePanel"]);
  assert.deepEqual(m.host_permissions, ["https://priors.trade/*"]);
  assert.deepEqual(m.optional_host_permissions, ["https://*/*"]);
  assert.equal(m.optional_permissions, undefined);
  for (const k of ["content_scripts", "web_accessible_resources", "declarative_net_request", "chrome_url_overrides", "devtools_page", "options_page", "update_url"]) assert.equal(m[k], undefined, k);
  const all = JSON.stringify(m);
  for (const p of ["proxy", "tabs", "webRequest", "scripting", "activeTab", "contextMenus", "offscreen", "<all_urls>", "debugger", "cookies", "history", "privacy"]) assert.ok(!all.includes(`"${p}"`), p);
  assert.equal(m.content_security_policy, undefined, "the MV3 default: script-src 'self'");
});

test("only https://go.priors.trade/* and https://priors.trade/* can message it (the relay page)", () => {
  assert.deepEqual(m.externally_connectable, { matches: ["https://go.priors.trade/*", "https://priors.trade/*"] });
});

test("its key (a public key only) fixes the unpacked id: ahneioplljplfgpacmmnjeeepniilleb (the relay page answers it and the store item's)", () => {
  const der = Buffer.from(m.key, "base64");
  assert.equal(crypto.createPublicKey({ key: der, format: "der", type: "spki" }).asymmetricKeyType, "rsa");
  const id = [...crypto.createHash("sha256").update(der).digest("hex").slice(0, 32)].map((h) => String.fromCharCode(97 + parseInt(h, 16))).join("");
  assert.equal(id, "ahneioplljplfgpacmmnjeeepniilleb");
});

test("its icons: PNGs of 16, 32, 48 and 128 px in icons/, and the toolbar button's are two of them", () => {
  const png = (rel) => {
    const b = fs.readFileSync(new URL("../" + rel, import.meta.url));
    assert.equal(b.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", rel + " is a PNG");
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  };
  assert.deepEqual(Object.keys(m.icons), ["16", "32", "48", "128"]);
  for (const [size, rel] of Object.entries(m.icons)) assert.deepEqual(png(rel), [Number(size), Number(size)], rel);
  assert.deepEqual(m.action.default_icon, { 16: m.icons[16], 32: m.icons[32] });
});

test("the manifest's and package.json's versions agree", () => {
  assert.equal(m.version, JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")).version);
});
