// The unpacked extension in Chromium (Playwright): dist/ loaded as Chrome loads it, the side panel's page rendered and
// driven, Check and Pay end to end. Every request is answered here and nothing leaves the machine: Priors' check
// (https://priors.trade/api/check), a stub x402 seller (https://seller.example) and the relay page at
// https://go.priors.trade/ext-relay (a stub page that answers with a fixed authorization and signature, through the
// extension's real externally_connectable messaging; or, with PRIORS_RELAY_DIR=<a built Priors site>, that site's own
// relay page with a stub EIP-6963 wallet). No key signs anything.
//
// The one difference from dist/: Chrome's prompt for a seller's origin (optional_host_permissions, asked at first use)
// cannot be clicked in a headless browser, so the copy loaded here lists the stub seller's origin as granted at install;
// the panel's own permission request then answers at once, as Chrome does for an origin already granted. And a tab the
// extension opens (chrome.tabs.create) makes its first request before Playwright's routes reach it: the test keeps the URL
// the panel opens, and loads it again in that tab through the routes (every host resolves nowhere, so that first request
// goes nowhere).
//   node build.mjs && node test/browser/panel.browser.mjs        (PRIORS_SHOTS=<dir>: a screenshot of each state)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DIST = path.join(ROOT, "dist");
const SHOTS = process.env.PRIORS_SHOTS ? path.resolve(process.env.PRIORS_SHOTS) : null;
const RELAY_DIR = process.env.PRIORS_RELAY_DIR ? path.resolve(process.env.PRIORS_RELAY_DIR) : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

const ID = "ahneioplljplfgpacmmnjeeepniilleb";
const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
const PAYTO = "0x9492510d0c0bb1ed2c9d1d7c5f7f1ff0e7d58cf8", DEFAULTED = "0x5555555555555555555555555555555555555555", UNREAD = "0x6666666666666666666666666666666666666666";
const FROM = "0x00000000000000000000000000000000000a11ce", SIG = "0x" + "11".repeat(65), TX = "0x" + "cd".repeat(32);
const accept = (payTo) => ({ scheme: "exact", network: "eip155:4663", amount: "50000", asset: USDG, payTo, maxTimeoutSeconds: 300, extra: { name: "Global Dollar", version: "1" } });
const required = (payTo) => ({ x402Version: 2, resource: { url: "https://seller.example/report", description: "A report", mimeType: "application/json" }, accepts: [accept(payTo)] });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64");
const unb64 = (s) => JSON.parse(Buffer.from(s, "base64").toString("utf8"));
const agent = (id, rec = {}) => ({ agentId: id, name: "Agent " + id, owner: PAYTO, matchedAs: ["owner"], record: { loansRepaid: 3, volumeRepaidUsdg: 30, activeLoans: 0, defaulted: false, ...rec } });
const CHECK = {
  [PAYTO]: { status: 200, body: { query: { address: PAYTO }, verdict: "repaid", agents: [agent(437)] } },
  [DEFAULTED]: { status: 200, body: { query: { address: DEFAULTED }, verdict: "defaulted", agents: [agent(51, { defaulted: true, default: { loanId: 51691, markedAt: 1763471243 } })] } },
  [UNREAD]: { status: 503, body: { error: "the index is not built yet; try again in a minute" } },
};
// the stub relay page: asks the extension for the payment, answers with a fixed authorization for exactly its offer
const RELAY_STUB = `<!doctype html><meta charset="utf-8"><title>relay stub</title><body><script>
const h = new URLSearchParams(location.hash.slice(1)), ext = h.get("ext"), id = h.get("req");
chrome.runtime.sendMessage(ext, { type: "priors-relay/request", id }, (reply) => {
  const r = reply.request, a = r.required.accepts.find((x) => x.payTo.toLowerCase() === r.expect.payTo.toLowerCase());
  const payment = { x402Version: 2, resource: r.required.resource, accepted: a, payload: { authorization: { from: ${JSON.stringify(FROM)}, to: a.payTo, value: a.amount, validAfter: "0", validBefore: String(Math.floor(Date.now() / 1000) + 300), nonce: "0x" + "ab".repeat(32) }, signature: ${JSON.stringify(SIG)} } };
  window.__payment = payment;
  chrome.runtime.sendMessage(ext, { type: "priors-relay/signed", id, payment }, (r2) => { document.body.dataset.done = JSON.stringify(r2); });
});
</script></body>`;
// the stub wallet for the real relay page (PRIORS_RELAY_DIR): EIP-6963, a fixed signature
const WALLET = ([from, sig, privacy]) => {
  if (location.origin !== "https://go.priors.trade") return;
  // the site's privacy choice already made, so its first-visit window does not cover the page
  if (privacy) try { localStorage.setItem("priors.privacy", JSON.stringify({ v: privacy, at: new Date().toISOString(), choices: { necessary: true, preferences: false } })); } catch (_) { /* the window then opens */ }
  const provider = { request: async ({ method }) => { if (method === "eth_requestAccounts" || method === "eth_accounts") return [from]; if (method === "eth_chainId") return "0x1237"; if (method === "wallet_switchEthereumChain") return null; if (method === "eth_signTypedData_v4") return sig; throw Object.assign(new Error("no"), { code: 4200 }); } };
  const detail = Object.freeze({ info: Object.freeze({ uuid: "6f1e8c84-0000-4000-8000-000000000001", name: "Stub Wallet", rdns: "trade.priors.stub", icon: "data:image/svg+xml;base64,PHN2Zy8+" }), provider });
  const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail }));
  window.addEventListener("eip6963:requestProvider", announce); announce();
};

let passed = 0, failed = 0;
const check = async (what, fn) => {
  try { await fn(); passed++; console.log("  ok  " + what); } catch (e) { failed++; console.log("  FAIL " + what + "\n       " + String((e && e.stack) || e).split("\n").slice(0, 8).join("\n       ")); }
};

// the loaded copy: dist/ with the stub seller's origin granted (above)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "priors-ext-"));
const EXT = path.join(tmp, "ext"), PROFILE = path.join(tmp, "profile");
fs.cpSync(DIST, EXT, { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(EXT, "manifest.json"), "utf8"));
manifest.host_permissions = [...manifest.host_permissions, "https://seller.example/*"];
fs.writeFileSync(path.join(EXT, "manifest.json"), JSON.stringify(manifest, null, 2));

const seen = { checks: [], seller: [], relay: [] };
let ctx = null;
try {
  ctx = await chromium.launchPersistentContext(PROFILE, { channel: "chromium", headless: true, viewport: { width: 420, height: 900 }, locale: "en-US", timezoneId: "UTC",
    // every host resolves nowhere: a request the routes below do not answer cannot leave the machine
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost"] });
  await ctx.route(() => true, async (route) => {
    const req = route.request(), u = new URL(req.url());
    if (u.protocol === "chrome-extension:" || u.protocol === "data:") return route.continue();
    if (u.origin === "https://priors.trade" && u.pathname === "/api/check" || u.origin === "https://go.priors.trade" && u.pathname === "/api/check") {
      seen.checks.push(u.origin + u.pathname + u.search);
      const c = CHECK[u.searchParams.get("address")] || { status: 200, body: { query: { address: u.searchParams.get("address") }, verdict: "no record", agents: [] } };
      return route.fulfill({ status: c.status, contentType: "application/json", body: JSON.stringify(c.body) });
    }
    if (u.origin === "https://seller.example") {
      const sig = req.headers()["payment-signature"];
      seen.seller.push({ path: u.pathname + u.search, method: req.method(), sig: sig || null });
      const payTo = u.searchParams.get("payee") || PAYTO;
      if (!sig) return route.fulfill({ status: 402, contentType: "application/json", headers: { "payment-required": b64(required(payTo)) }, body: "{}" });
      if (u.searchParams.get("fail") === "1") return route.abort("connectionreset");
      return route.fulfill({ status: 200, contentType: "application/json", headers: { "payment-response": b64({ success: true, transaction: TX, network: "eip155:4663", payer: FROM }) }, body: JSON.stringify({ report: "the paid answer" }) });
    }
    if (u.origin === "https://go.priors.trade") {
      seen.relay.push(u.pathname);
      if (!RELAY_DIR) return route.fulfill({ status: 200, contentType: "text/html", body: RELAY_STUB });
      let rel = u.pathname.replace(/^\/+/, "") || "index.html";
      if (!path.extname(rel)) rel += ".html";
      const f = path.join(RELAY_DIR, rel);
      if (!f.startsWith(RELAY_DIR) || !fs.existsSync(f)) return route.fulfill({ status: 404, body: "not found" });
      const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml" };
      return route.fulfill({ status: 200, contentType: types[path.extname(f)] || "application/octet-stream", body: fs.readFileSync(f) });
    }
    if (u.origin === "https://evil.example") return route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>x</title>" });
    return route.abort();
  });
  if (RELAY_DIR) await ctx.addInitScript(WALLET, [FROM, SIG, (/const VERSION = "([^"]+)"/.exec(fs.existsSync(path.join(RELAY_DIR, "privacy.js")) ? fs.readFileSync(path.join(RELAY_DIR, "privacy.js"), "utf8") : "") || [])[1] || null]);
  if (process.env.PRIORS_DEBUG) { ctx.on("requestfailed", (r) => console.log("       (failed: " + r.url().slice(0, 120) + " " + (r.failure() || {}).errorText + ")")); ctx.on("request", (r) => { if (!/^chrome-extension:/.test(r.url())) console.log("       (request: " + r.url().slice(0, 120) + ")"); }); }
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent("serviceworker", { timeout: 20000 });
  const id = new URL(sw.url()).host;
  const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(150); await page.screenshot({ path: path.join(SHOTS, name + ".png"), fullPage: true }); } };
  const panel = async () => { const p = await ctx.newPage(); p.errs = []; p.on("pageerror", (e) => p.errs.push(e.message)); await p.goto(`chrome-extension://${id}/panel.html`); return p; };
  const status = (p) => p.locator("#status").innerText();
  // the record's lines, one per paragraph, as shown
  const recordText = async (p) => (await p.locator("#records p").allInnerTexts()).join("\n");

  await check("Chrome loads it unpacked: its service worker runs, and its id is the one its key gives (ahneioplljplfgpacmmnjeeepniilleb)", async () => {
    assert.equal(id, ID);
    assert.match(sw.url(), /\/background\.js$/);
  });

  await check("the panel renders: its title, its lead (\"Checks the payee's Priors record before you pay.\"), the field and Check; no error", async () => {
    const p = await panel();
    assert.equal(await p.locator("h1").innerText(), "Priors");
    assert.match(await p.locator("#lead").innerText(), /^Checks the payee's Priors record before you pay\./);
    assert.equal(await p.locator("#q-label").innerText(), "An address (0x…) or an https URL");
    assert.equal(await p.locator("#check").innerText(), "Check");
    assert.equal(await p.locator("#pay:visible").count(), 0);
    assert.deepEqual(p.errs, []);
    await shot(p, "panel-empty");
    await p.close();
  });

  await check("Check an address: Priors' check of it (source=before), its agent and loans repaid, \"Not an endorsement.\" last; no Pay", async () => {
    const p = await panel();
    seen.checks.length = 0;
    await p.fill("#q", PAYTO); await p.click("#check");
    await p.waitForFunction(() => /Not an endorsement\./.test(document.getElementById("records").innerText));
    assert.deepEqual(seen.checks, [`https://priors.trade/api/check?address=${PAYTO}&source=before`]);
    assert.equal(await recordText(p), "Priors' check ties 0x9492…8cf8 to:\n#437 Agent 437 · its owner's address · 3 loans repaid\nNot an endorsement.");
    assert.equal(await p.locator("#pay:visible").count(), 0);
    await shot(p, "panel-address");
    await p.close();
  });

  await check("Check a URL that answers 402, then Pay: the offer, the payee's record, Pay; the relay page gets the payment and hands back the signed one; the panel sends the paid request with exactly that payment, and shows the answer and its receipt", async () => {
    const p = await panel();
    seen.seller.length = 0; seen.relay.length = 0;
    await p.fill("#q", "https://seller.example/report"); await p.click("#check");
    await p.waitForFunction(() => !document.getElementById("pay-btn").hidden);
    assert.equal(await p.locator("#offer-list").innerText(), `0.05 USDG, paid to ${PAYTO}`);
    assert.match(await recordText(p), /#437 Agent 437 · its owner's address · 3 loans repaid\nNot an endorsement\.$/);
    assert.equal(await p.locator("#pay-btn").innerText(), "Pay 0.05 USDG with your wallet");
    assert.deepEqual(seen.seller.map((s) => [s.method, s.sig]), [["GET", null]]);
    await shot(p, "panel-402");
    await p.evaluate(() => { const open = chrome.tabs.create.bind(chrome.tabs); chrome.tabs.create = (o) => { window.__opened = o.url; return open(o); }; });
    const tab = ctx.waitForEvent("page");
    await p.click("#pay-btn");
    const relay = await tab;
    const opened = await p.evaluate(() => window.__opened);
    assert.match(opened, new RegExp(`^https://go\\.priors\\.trade/ext-relay#ext=${ID}&req=[0-9a-f]{32}$`));
    await relay.goto(opened);
    if (RELAY_DIR) {
      await relay.waitForFunction(() => /Not an endorsement\./.test((document.getElementById("er-record") || {}).innerText || ""), null, { timeout: 20000 });
      await relay.click("#er-wallets button[data-wallet]");
      await relay.click("#er-sign");
    }
    if (process.env.PRIORS_DEBUG) {
      relay.on("console", (m) => console.log("       (relay console: " + m.text().slice(0, 160) + ")"));
      await relay.waitForTimeout(3000);
      console.log("       (relay: " + JSON.stringify(await relay.evaluate(() => ({ rt: !!(window.chrome && chrome.runtime && chrome.runtime.sendMessage), done: document.body.dataset.done || null, paid: !!window.__payment }))) + ")");
      console.log("       (session: " + JSON.stringify(await sw.evaluate(async () => Object.fromEntries(Object.entries(await chrome.storage.session.get(null)).map(([k, v]) => [k, { payment: !!v.payment }])))) + "; status: " + await status(p) + ")");
    }
    await p.waitForFunction(() => !document.getElementById("result").hidden, null, { timeout: 20000 });
    assert.equal(await p.locator("#result-status").innerText(), "https://seller.example/report answered 200 to the paid request.");
    assert.equal(await p.locator("#result-receipt").innerText(), `Settled on Robinhood Chain: transaction ${TX}`);
    assert.equal(await p.locator("#result-body").innerText(), JSON.stringify({ report: "the paid answer" }));
    const paid = seen.seller.filter((s) => s.sig);
    assert.equal(paid.length, 1, "one paid request");
    const payment = unb64(paid[0].sig);
    assert.deepEqual(Object.keys(payment).sort(), ["accepted", "payload", "resource", "x402Version"]);
    assert.deepEqual(payment.accepted, accept(PAYTO));
    assert.equal(payment.payload.signature, SIG);
    assert.equal(payment.payload.authorization.to, PAYTO); assert.equal(payment.payload.authorization.value, "50000"); assert.equal(payment.payload.authorization.from, FROM);
    if (!RELAY_DIR) {
      assert.deepEqual(payment, await relay.evaluate(() => window.__payment), "exactly the payment the relay page signed");
      const req = new URL(relay.url()).hash.match(/req=([0-9a-f]{32})/)[1];
      assert.deepEqual(JSON.parse(await relay.evaluate(() => document.body.dataset.done)), { type: "priors-relay/received", id: req }, "the extension's answer to the relay page");
    }
    const left = await sw.evaluate(async () => Object.keys(await chrome.storage.session.get(null)));
    assert.deepEqual(left, [], "the waiting payment removed once sent");
    assert.deepEqual(p.errs, []);
    await shot(p, "panel-paid");
    if (RELAY_DIR) await shot(relay, "relay-signed");
    await relay.close(); await p.close();
  });

  await check("the paid request fails after the signature: said, with the time after which the authorization cannot be used; no answer or receipt shown", async () => {
    const p = await panel();
    seen.seller.length = 0;
    await p.fill("#q", "https://seller.example/report?fail=1"); await p.click("#check");
    await p.waitForFunction(() => !document.getElementById("pay-btn").hidden);
    await p.evaluate(() => { const open = chrome.tabs.create.bind(chrome.tabs); chrome.tabs.create = (o) => { window.__opened = o.url; return open(o); }; });
    const tab = ctx.waitForEvent("page");
    await p.click("#pay-btn");
    const relay = await tab;
    await relay.goto(await p.evaluate(() => window.__opened));
    if (RELAY_DIR) {
      await relay.waitForFunction(() => /Not an endorsement\./.test((document.getElementById("er-record") || {}).innerText || ""), null, { timeout: 20000 });
      await relay.click("#er-wallets button[data-wallet]"); await relay.click("#er-sign");
    }
    await p.waitForFunction(() => /did not answer the paid request/.test(document.getElementById("status").innerText), null, { timeout: 20000 });
    assert.match(await status(p), /^https:\/\/seller\.example\/report\?fail=1 did not answer the paid request\. If it received the payment, it can settle it until \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ; after that the authorization cannot be used\.$/);
    assert.equal(await p.locator("#result:visible").count(), 0, "no answer, no receipt");
    assert.equal(seen.seller.filter((x) => x.sig).length, 1, "the one paid request, sent once");
    await relay.close(); await p.close();
  });

  await check("a payee tied to an agent that defaulted: its record says so, the refusal is said, and there is no Pay", async () => {
    const p = await panel();
    await p.fill("#q", `https://seller.example/report?payee=${DEFAULTED}`); await p.click("#check");
    await p.waitForFunction(() => !document.getElementById("pay-off").hidden);
    assert.match(await recordText(p), /#51 Agent 51 · its owner's address · defaulted on a Priors loan \(loan #51691, marked 2025-11-18\)\nNot an endorsement\./);
    assert.equal(await p.locator("#pay-off").innerText(), "Pay is off: Priors' check ties 0x5555…5555 to an agent that defaulted on a Priors loan, and the extension pays no such address.");
    assert.equal(await p.locator("#pay-btn:visible").count(), 0);
    await shot(p, "panel-defaulted");
    await p.close();
  });

  await check("a check that cannot be read: \"could not be read\", never \"no record\"; Pay off until it can be read", async () => {
    const p = await panel();
    await p.fill("#q", `https://seller.example/report?payee=${UNREAD}`); await p.click("#check");
    await p.waitForFunction(() => !document.getElementById("pay-off").hidden);
    assert.equal(await recordText(p), "Priors' check of 0x6666…6666 could not be read.\nNot an endorsement.");
    assert.equal(await p.locator("#pay-off").innerText(), "Pay is off until Priors' check of 0x6666…6666 can be read.");
    assert.equal(await p.locator("#pay-btn:visible").count(), 0);
    await p.close();
  });

  await check("a page on any other origin cannot message the extension (externally_connectable names Priors' two origins only)", async () => {
    const p = await ctx.newPage();
    await p.goto("https://evil.example/");
    assert.equal(await p.evaluate(() => !!(window.chrome && window.chrome.runtime && window.chrome.runtime.sendMessage)), false);
    await p.close();
  });
} finally {
  if (ctx) await ctx.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\npanel (Chromium): ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
