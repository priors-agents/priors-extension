// The relay page's messages: who may send them, what the extension answers, and the signed payment it takes back
// (the x402 v2 payload alone, for exactly the payment the panel showed and checked).
import test from "node:test";
import assert from "node:assert/strict";
import { answer, checkSigned, pendingOf, relayUrl, idOf, fromRelay, stale } from "../src/lib/relay.js";
import { read402, usdgOffer, toBase64 } from "../src/lib/offers.js";

const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
const A = "0x9492510d0c0bb1ed2c9d1d7c5f7f1ff0e7d58cf8", B = "0x1111111111111111111111111111111111111111", FROM = "0x00000000000000000000000000000000000a11ce";
const ID = "0123456789abcdef0123456789abcdef";
const NOW = 1_800_000_000_000, NOW_S = NOW / 1000;
const ACCEPT = { scheme: "exact", network: "eip155:4663", amount: "50000", asset: USDG, payTo: A, maxTimeoutSeconds: 300, extra: { name: "Global Dollar", version: "1" } };
const REQUIRED = { x402Version: 2, resource: { url: "https://seller.example/r", description: "d", mimeType: "application/json" }, accepts: [ACCEPT] };
const offer = usdgOffer(read402({ status: 402, header: toBase64(REQUIRED) }));
const pending = (o = {}) => ({ ...pendingOf({ id: ID, url: "https://seller.example/r", method: "GET", body: null, required: REQUIRED, offer, now: NOW }), ...o });
const RELAY = { origin: "https://go.priors.trade", url: "https://go.priors.trade/ext-relay#ext=x&req=y" };
const auth = (o = {}) => ({ from: FROM, to: A, value: "50000", validAfter: "0", validBefore: String(NOW_S + 300), nonce: "0x" + "ab".repeat(32), ...o });
const payment = (o = {}, a = {}) => ({ x402Version: 2, resource: REQUIRED.resource, accepted: ACCEPT, payload: { authorization: auth(a), signature: "0x" + "11".repeat(65) }, ...o });
const code = (fn) => { try { fn(); } catch (e) { return e.code; } return null; };

test("the relay page's link: go.priors.trade/ext-relay with this extension's id and the request's in its fragment", () => {
  assert.equal(relayUrl("ahneioplljplfgpacmmnjeeepniilleb", ID), `https://go.priors.trade/ext-relay#ext=ahneioplljplfgpacmmnjeeepniilleb&req=${ID}`);
  assert.equal(idOf(new Uint8Array(16).fill(171)), "ab".repeat(16));
});

test("only https://go.priors.trade and https://priors.trade may send (externally_connectable's matches, checked again)", () => {
  assert.equal(fromRelay(RELAY), true);
  assert.equal(fromRelay({ url: "https://priors.trade/ext-relay" }), true);
  for (const s of [{ origin: "https://evil.example" }, { url: "http://go.priors.trade/ext-relay" }, { url: "https://go.priors.trade.evil.example/" }, {}, null]) assert.equal(fromRelay(s), false, JSON.stringify(s));
  const { reply } = answer({ type: "priors-relay/request", id: ID }, { origin: "https://evil.example" }, pending(), NOW);
  assert.deepEqual(reply, { type: "priors-relay/error", id: ID, error: "origin" });
});

test("the request: the resource, the 402 and what the panel checked; nothing for an unknown, expired or already signed id", () => {
  const { reply, pending: p } = answer({ type: "priors-relay/request", id: ID }, RELAY, pending(), NOW + 1000);
  assert.deepEqual(reply, { type: "priors-relay/request", id: ID, request: { resource: "https://seller.example/r", required: REQUIRED, expect: { asset: USDG, amount: "50000", payTo: A } } });
  assert.equal(p.payment, null);
  assert.equal(answer({ type: "priors-relay/request", id: ID }, RELAY, null, NOW).reply.error, "unknown");
  assert.equal(answer({ type: "priors-relay/request", id: ID }, RELAY, pending(), NOW + 10 * 60 * 1000 + 1).reply.error, "unknown", "expired");
  assert.equal(answer({ type: "priors-relay/request", id: ID }, RELAY, pending({ payment: payment() }), NOW).reply.error, "unknown", "signed already");
  assert.equal(answer({ type: "priors-relay/request", id: "x" }, RELAY, pending(), NOW).reply.error, "message");
  assert.equal(answer({ type: "priors-relay/request", id: ID, extra: 1 }, RELAY, pending(), NOW).reply.error, "message");
});

test("the signed payment: taken and kept for the panel when it is exactly the x402 v2 payload for the payment shown", () => {
  const { reply, pending: p } = answer({ type: "priors-relay/signed", id: ID, payment: payment() }, RELAY, pending(), NOW);
  assert.deepEqual(reply, { type: "priors-relay/received", id: ID });
  assert.deepEqual(p.payment, payment());
  const noResource = { ...REQUIRED, resource: undefined };
  delete noResource.resource;
  const { x402Version, accepted, payload } = payment();
  assert.deepEqual(checkSigned({ x402Version, accepted, payload }, pending({ required: noResource }), NOW_S), { x402Version, accepted, payload });
});

test("the same payment with its keys in another order (as chrome.storage hands an object back: keys sorted) is the same payment; a value that differs is not", () => {
  const sorted = (x) => (Array.isArray(x) ? x.map(sorted) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sorted(x[k])])) : x);
  assert.deepEqual(checkSigned(sorted(payment()), pending(), NOW_S), sorted(payment()));
  assert.equal(checkSigned(payment(), sorted(pending()), NOW_S).x402Version, 2);
  assert.equal(code(() => checkSigned(sorted(payment({ resource: { ...REQUIRED.resource, url: "https://else.example" } })), pending(), NOW_S)), "resource");
  assert.equal(code(() => checkSigned(sorted(payment({ accepted: { ...ACCEPT, extra: { name: "Global Dollar", version: "2" } } })), pending(), NOW_S)), "accepted");
});

test("a message or a payment carrying more than the signed payload is refused", () => {
  assert.equal(answer({ type: "priors-relay/signed", id: ID, payment: payment(), wallet: "Stub" }, RELAY, pending(), NOW).reply.error, "message");
  assert.equal(code(() => checkSigned(payment({ from: FROM }), pending(), NOW_S)), "shape");
  assert.equal(code(() => checkSigned({ ...payment(), payload: { ...payment().payload, record: {} } }, pending(), NOW_S)), "shape");
  assert.equal(code(() => checkSigned(payment({}, { extra: 1 }), pending(), NOW_S)), "shape");
  const { reply, pending: p } = answer({ type: "priors-relay/signed", id: ID, payment: payment({ from: FROM }) }, RELAY, pending(), NOW);
  assert.equal(reply.error, "payment:shape"); assert.equal(p.payment, null, "nothing kept");
});

test("a payment for anything but the payment shown is refused: another offer, payTo, amount, version or resource", () => {
  assert.equal(code(() => checkSigned(payment({ accepted: { ...ACCEPT, payTo: B } }), pending(), NOW_S)), "accepted");
  assert.equal(code(() => checkSigned(payment({}, { to: B }), pending(), NOW_S)), "payTo");
  assert.equal(code(() => checkSigned(payment({}, { value: "50001" }), pending(), NOW_S)), "amount");
  assert.equal(code(() => checkSigned(payment({ x402Version: 1 }), pending(), NOW_S)), "version");
  assert.equal(code(() => checkSigned(payment({ resource: { url: "https://else.example" } }), pending(), NOW_S)), "resource");
  assert.equal(code(() => checkSigned(payment({}, { from: "nope" }), pending(), NOW_S)), "from");
});

test("usable now and for at most 600 s (and a minute's clock skew); a whole nonce and a signature of at least 65 bytes", () => {
  assert.equal(code(() => checkSigned(payment({}, { validBefore: String(NOW_S) }), pending(), NOW_S)), "validBefore", "already over");
  assert.equal(code(() => checkSigned(payment({}, { validBefore: String(NOW_S + 661) }), pending(), NOW_S)), "validBefore", "too long");
  assert.equal(checkSigned(payment({}, { validBefore: String(NOW_S + 660) }), pending(), NOW_S).x402Version, 2);
  assert.equal(code(() => checkSigned(payment({}, { validAfter: "1" }), pending(), NOW_S)), "validAfter");
  assert.equal(code(() => checkSigned(payment({}, { nonce: "0x12" }), pending(), NOW_S)), "nonce");
  assert.equal(code(() => checkSigned({ ...payment(), payload: { authorization: auth(), signature: "0x" + "11".repeat(64) } }, pending(), NOW_S)), "signature");
});

test("the waiting payments to clear: each older than 10 minutes, and any entry that is not one; nothing else in session storage", () => {
  const all = { ["pending:" + ID]: pending(), ["pending:" + "f".repeat(32)]: pending({ id: "f".repeat(32), createdAt: NOW - 10 * 60 * 1000 - 1 }), ["pending:" + "e".repeat(32)]: "junk", other: { createdAt: 0 } };
  assert.deepEqual(stale(all, NOW).sort(), ["pending:" + "e".repeat(32), "pending:" + "f".repeat(32)]);
  assert.deepEqual(stale({}, NOW), []);
  assert.deepEqual(stale(all, NOW + 10 * 60 * 1000 + 1).sort(), ["pending:" + ID, "pending:" + "e".repeat(32), "pending:" + "f".repeat(32)]);
});
