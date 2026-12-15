// The words: every sentence the panel says, and the README and PRIVACY.md, keep Priors' rules. No claim that a check
// keeps anyone from harm; "safe" only as the Safe; "cover", never "insurance"; no "leverage", no "not audited"; no price
// talk; no promise; nothing names the PRIORS token; nothing on whether to pay; "Not an endorsement." under every answer.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { WORDS } from "../src/lib/words.js";

const strings = [];
// each sentence that takes values, said with sample ones (an amount, an address, a status or a date)
const SAMPLE = ["0.05", "0x9492…8cf8", "402"];
const walk = (v) => {
  if (typeof v === "string") strings.push(v);
  else if (typeof v === "function") strings.push(String(v(...SAMPLE.slice(0, Math.max(1, v.length)))));
  else if (v && typeof v === "object") Object.values(v).forEach(walk);
};
walk(WORDS);
strings.push(WORDS.record.x402({ n: 2, sellers: 1 }, { n: 3, payers: 2 }), WORDS.record.repaid(1), WORDS.record.open(2), WORDS.record.sells("Name", 1));
const docs = ["README.md", "PRIVACY.md"].map((f) => [f, fs.readFileSync(new URL("../" + f, import.meta.url), "utf8")]);

const BANNED = [
  [/\bsafe(?:ly|ty|r|st)?\b/i, "\"safe\" (only the Safe)"], [/protect/i, "protect"], [/\binsur/i, "insurance"], [/leverag/i, "leverage"],
  [/not audited|unaudited/i, "not audited"], [/\bprice|\bcheap|\bexpensive|\bpump|\bmoon\b|\bto the moon/i, "price talk"],
  [/\bwill\b|\bguarantee|\bapproved\b|\bpromise/i, "a promise"], [/\$PRIORS|\bPRIORS\b/, "the token"], [/\btrusted\b|\bverified seller/i, "a judgement"],
  [/\bshould (?:you )?pay\b|\brecommend|\bendorse(?!ment\.)/i, "advice"],
];
const scrub = (s) => s.replace(/\bthe Safe\b/g, "");

test("every sentence the panel says keeps the rules", () => {
  assert.ok(strings.length >= 40, `${strings.length} strings`);
  const bad = [];
  for (const s of strings) for (const [re, what] of BANNED) if (re.test(scrub(s))) bad.push(`${what}: ${s}`);
  assert.deepEqual(bad, []);
});

test("the README and PRIVACY.md keep them too, and the README says what the check is: it checks the payee's Priors record before you pay", () => {
  const bad = [];
  for (const [f, t] of docs) for (const [re, what] of BANNED) { const m = re.exec(scrub(t)); if (m) bad.push(`${f}: ${what}: …${t.slice(Math.max(0, m.index - 40), m.index + 40)}…`); }
  assert.deepEqual(bad, []);
  assert.match(docs[0][1], /checks the payee's Priors record before you pay/);
});

test("\"Not an endorsement.\" is one of the panel's sentences, and every record ends with it (test/check.test.mjs)", () => {
  assert.equal(WORDS.record.note, "Not an endorsement.");
});
