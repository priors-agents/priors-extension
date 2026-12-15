// Reading a 402: x402 v2's PAYMENT-REQUIRED header, v1's body, and the one offer v0 pays.
import test from "node:test";
import assert from "node:assert/strict";
import { read402, payees, usdgOffer, payBlock, toBase64, fromBase64 } from "../src/lib/offers.js";

const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
const A = "0x9492510d0c0bb1ed2c9d1d7c5f7f1ff0e7d58cf8", B = "0x1111111111111111111111111111111111111111";
const accept = (o = {}) => ({ scheme: "exact", network: "eip155:4663", amount: "50000", asset: USDG, payTo: A, maxTimeoutSeconds: 300, extra: { name: "Global Dollar", version: "1" }, ...o });
const v2 = (accepts, o = {}) => ({ x402Version: 2, resource: { url: "https://seller.example/r" }, accepts, ...o });

test("a 402 with PAYMENT-REQUIRED (x402 v2): its offers, the accept kept as raw", () => {
  const r = read402({ status: 402, header: toBase64(v2([accept()])), bodyText: "" });
  assert.equal(r.kind, "402"); assert.equal(r.version, 2);
  assert.deepEqual(r.required, v2([accept()]));
  assert.equal(r.offers.length, 1);
  assert.deepEqual(r.offers[0].raw, accept());
  assert.equal(r.offers[0].amount, "50000"); assert.equal(r.offers[0].payTo, A);
});

test("a 402 with its request in the body (x402 v1): maxAmountRequired is the amount", () => {
  const body = { x402Version: 1, accepts: [{ scheme: "exact", network: "robinhood", maxAmountRequired: "10000", asset: USDG, payTo: B, resource: "https://s/x" }] };
  const r = read402({ status: 402, header: null, bodyText: JSON.stringify(body) });
  assert.equal(r.kind, "402"); assert.equal(r.version, 1); assert.equal(r.offers[0].amount, "10000");
});

test("not a 402, and a 402 that cannot be read", () => {
  assert.deepEqual(read402({ status: 200, header: toBase64(v2([accept()])), bodyText: "{}" }), { kind: "not402", status: 200 });
  assert.deepEqual(read402({ status: 404, header: null, bodyText: "" }), { kind: "not402", status: 404 });
  assert.equal(read402({ status: 402, header: "%%%not base64", bodyText: "nope" }).kind, "unreadable");
  assert.equal(read402({ status: 402, header: toBase64({ x402Version: 2 }), bodyText: "{}" }).kind, "unreadable");
  assert.equal(read402({ status: 402, header: null, bodyText: JSON.stringify({ accepts: "x" }) }).kind, "unreadable");
});

test("base64 JSON both ways, UTF-8 included", () => {
  const o = { name: "Café – 東京", n: 1 };
  assert.deepEqual(fromBase64(toBase64(o)), o);
  assert.equal(fromBase64("!!"), null);
});

test("the payees: each distinct payTo once, lower case, at most 4", () => {
  const r = read402({ status: 402, header: toBase64(v2([accept(), accept({ payTo: A.toUpperCase().replace("0X", "0x") }), accept({ payTo: B }), accept({ payTo: "nope" }),
    accept({ payTo: "0x" + "2".repeat(40) }), accept({ payTo: "0x" + "3".repeat(40) }), accept({ payTo: "0x" + "4".repeat(40) })])) });
  assert.deepEqual(payees(r), [A, B, "0x" + "2".repeat(40), "0x" + "3".repeat(40)]);
});

test("the offer v0 pays: exact, Robinhood Chain, USDG, whatever its place among the offers", () => {
  const other = accept({ asset: "0x0000000000000000000000000000000000000bad", payTo: B });
  const r = read402({ status: 402, header: toBase64(v2([other, accept()])) });
  assert.deepEqual(usdgOffer(r).raw, accept());
  assert.equal(usdgOffer(read402({ status: 402, header: toBase64(v2([other])) })), null);
  assert.equal(usdgOffer(read402({ status: 402, header: toBase64(v2([accept({ network: "eip155:8453" })])) })), null);
  assert.equal(usdgOffer(read402({ status: 402, header: toBase64(v2([accept({ scheme: "upto" })])) })), null);
  assert.equal(usdgOffer(read402({ status: 402, header: toBase64(v2([accept({ amount: "0.05" })])) })), null);
});

test("why v0 cannot pay: version 1, no USDG offer, over 20 USDG, no signing domain; none when it can", () => {
  const h = (accepts, o) => read402({ status: 402, header: toBase64(v2(accepts, o)) });
  assert.equal(payBlock(h([accept()])), null);
  assert.equal(payBlock(h([accept({ amount: "20000000" })])), null, "20 USDG exactly");
  assert.equal(payBlock(h([accept({ amount: "20000001" })])), "max");
  assert.equal(payBlock(h([accept({ extra: {} })])), "domain");
  assert.equal(payBlock(h([accept({ network: "eip155:8453" })])), "nousdg");
  assert.equal(payBlock(h([accept()], { x402Version: 1 })), "v1");
  assert.equal(payBlock({ kind: "not402", status: 200 }), "nousdg");
});

test("the payee of the offer v0 pays is always among those checked, first, even past the fourth distinct payee", () => {
  const other = (i) => accept({ asset: "0x0000000000000000000000000000000000000bad", payTo: "0x" + String(i).repeat(40) });
  const r = read402({ status: 402, header: toBase64(v2([other(2), other(3), other(4), other(5), accept({ payTo: B })])) });
  assert.equal(usdgOffer(r).payTo, B);
  assert.deepEqual(payees(r), [B, "0x" + "2".repeat(40), "0x" + "3".repeat(40), "0x" + "4".repeat(40)]);
});
