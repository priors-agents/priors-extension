// Priors' check of a payee, through @priors/x402's priorsCheck: its states, its refusal rule, and the panel's lines.
import test from "node:test";
import assert from "node:assert/strict";
import { checkPayee, payAllowed, recordLines } from "../src/lib/check.js";

const A = "0x9492510d0c0bb1ed2c9d1d7c5f7f1ff0e7d58cf8";
const agent = (id, rec = {}, o = {}) => ({ agentId: id, name: "Agent " + id, owner: A, matchedAs: ["owner"], record: { loansRepaid: 3, volumeRepaidUsdg: 30, activeLoans: 0, defaulted: false, ...rec }, ...o });
const answer = (agents, extra = {}) => ({ query: { address: A }, block: 1, timestamp: 1, verdict: agents.length ? "repaid" : "no record", agents, ...extra });
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const stub = (respond) => { const asked = []; return { asked, fetchImpl: async (url, init) => { asked.push({ url, method: init?.method }); return respond(url); } }; };

test("one GET of https://priors.trade/api/check?address=<payTo, lower case>&source=before", async () => {
  const s = stub(() => json(answer([])));
  await checkPayee(A.toUpperCase().replace("0X", "0x"), { fetchImpl: s.fetchImpl });
  assert.equal(s.asked.length, 1);
  assert.equal(s.asked[0].url, `https://priors.trade/api/check?address=${A}&source=before`);
  assert.equal(s.asked[0].method, "GET");
});

test("a record with no default: allowed, its agents listed with their loans repaid", async () => {
  const r = await checkPayee(A, stub(() => json(answer([agent(437, { activeLoans: 1 })]))));
  assert.equal(r.outcome, "allowed"); assert.equal(payAllowed(r), true);
  assert.deepEqual(recordLines(r), ["Priors' check ties 0x9492…8cf8 to:", "#437 Agent 437 · its owner's address · 3 loans repaid · 1 loan open", "Not an endorsement."]);
});

test("no record: allowed (priorsCheck's noRecord \"allow\"), said in payee-check's words", async () => {
  const r = await checkPayee(A, stub(() => json(answer([]))));
  assert.equal(r.outcome, "no_record"); assert.equal(payAllowed(r), true);
  assert.deepEqual(recordLines(r), ["A payer's check of 0x9492…8cf8 on Priors finds no record.", "Not an endorsement."]);
});

test("the refusal rule: an address tied to an agent that defaulted is refused, the loan and its date said", async () => {
  const d = agent(51, { defaulted: true, default: { loanId: 51691, markedAt: 1763471243 } }, { matchedAs: ["declared wallet"] });
  const r = await checkPayee(A, stub(() => json(answer([agent(437), d], { verdict: "defaulted" }))));
  assert.equal(r.outcome, "defaulted"); assert.equal(payAllowed(r), false);
  assert.deepEqual(recordLines(r), ["Priors' check ties 0x9492…8cf8 to:", "#437 Agent 437 · its owner's address · 3 loans repaid",
    "#51 Agent 51 · its declared wallet · defaulted on a Priors loan (loan #51691, marked 2025-11-18)", "Not an endorsement."]);
});

test("a check that cannot be read is \"could not be read\", never \"no record\", and refuses: an HTTP error, a body that is not an answer, no JSON, no answer at all", async () => {
  for (const [what, respond] of [["503", () => json({ error: "the index is not built yet" }, 503)], ["no agents list", () => json({ verdict: "no record" })],
    ["an entry without its record", () => json(answer([{ agentId: 1 }]))], ["not JSON", () => new Response("<html>", { status: 200 })], ["network", () => { throw new TypeError("fetch failed"); }]]) {
    const r = await checkPayee(A, stub(respond));
    assert.equal(r.outcome, "unread", what); assert.equal(payAllowed(r), false, what); assert.equal(r.body, null, what);
    const lines = recordLines(r);
    assert.deepEqual(lines, ["Priors' check of 0x9492…8cf8 could not be read.", "Not an endorsement."], what);
    assert.ok(!lines.some((l) => /no record/i.test(l)), what);
  }
});

test("a check that does not answer in time is unread", async () => {
  const r = await checkPayee(A, { timeoutMs: 50, fetchImpl: () => new Promise(() => {}) });
  assert.equal(r.outcome, "unread");
});

test("identities, a seller and its x402 counts: their own words as text lines; the facilitator's listing state never said; an identity or a seller is not a record", async () => {
  const b = answer([], {
    identities: { readAt: 1, identities: [{ agentId: 9001, name: "<img src=x onerror=alert(1)>", matchedAs: ["declared wallet"], hasRecord: false }, { agentId: 9002, name: null, matchedAs: ["owner"], hasRecord: false }], more: 2, note: "n" },
    seller: { readAt: 1, name: "Priors report API", url: "https://report.example/x?a=<b>", status: "hidden", registeredAt: 1, settled: { count: 510, usdg: 5 }, note: "n" },
    x402: { readAt: 1, days: 30, paid: { n: 1, usdg: 0, sellers: 1 }, received: { n: 7, usdg: 1, payers: 3 }, first: 1, src: "s", note: "n" },
  });
  const r = await checkPayee(A, stub(() => json(b)));
  assert.equal(r.outcome, "no_record");
  assert.deepEqual(recordLines(r), [
    "A payer's check of 0x9492…8cf8 on Priors finds no record.",
    "The ERC-8004 registry's own files tie this address to:",
    "#9001 <img src=x onerror=alert(1)> · its declared wallet · no Priors record yet",
    "#9002 · its owner's address · no Priors record yet",
    "And 2 more.",
    "A seller on Priors' x402 facilitator, named \"Priors report API\" in its own words (510 payments settled).",
    "Its link, in its own words: https://report.example/x?a=<b>",
    "Over x402 on Priors' facilitator in the last 30 days, it paid 1 time, to 1 seller; it was paid 7 times, by 3 payers.",
    "Not an endorsement.",
  ]);
});

test("\"Not an endorsement.\" is the last line of every answer", async () => {
  for (const respond of [() => json(answer([])), () => json(answer([agent(1)])), () => json(answer([agent(1, { defaulted: true })])), () => json({}, 500)]) {
    const r = await checkPayee(A, stub(respond));
    assert.equal(recordLines(r).at(-1), "Not an endorsement.");
  }
  assert.equal(recordLines(null).at(-1), "Not an endorsement.");
});
