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

test("its key (a public key only) fixes its id: ahneioplljplfgpacmmnjeeepniilleb, the one the relay page answers", () => {
  const der = Buffer.from(m.key, "base64");
  assert.equal(crypto.createPublicKey({ key: der, format: "der", type: "spki" }).asymmetricKeyType, "rsa");
  const id = [...crypto.createHash("sha256").update(der).digest("hex").slice(0, 32)].map((h) => String.fromCharCode(97 + parseInt(h, 16))).join("");
  assert.equal(id, "ahneioplljplfgpacmmnjeeepniilleb");
});

test("the manifest's and package.json's versions agree", () => {
  assert.equal(m.version, JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")).version);
});
