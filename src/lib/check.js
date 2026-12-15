// Priors' check of a payee before the panel offers to pay it: @priors/x402's priorsCheck (the published package, bundled),
// whose rule is the extension's: one GET of https://priors.trade/api/check?address=<payTo>&source=before; a payee tied to
// an agent that defaulted on a Priors loan is refused; a check that cannot be read refuses too (it is never "no record");
// a payee with no record is allowed. The panel shows what the check found, in the words of Priors' own pages.
import { priorsCheck } from "@priors/x402/check";
import { CHECK_API } from "./constants.js";
import { WORDS } from "./words.js";
import { short, day } from "./format.js";

const W = WORDS.record;
const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const whole = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);

/**
 * Priors' check of `address`: { address, outcome: "allowed" | "no_record" | "defaulted" | "unread", why, body }.
 * `body` is the check's whole answer (for its identities, seller and x402 counts), null when unread. Pay is offered only
 * for "allowed" and "no_record".
 */
export async function checkPayee(address, { fetchImpl = globalThis.fetch, checkUrl = CHECK_API, timeoutMs = 8000 } = {}) {
  let body = null, reading = null;
  // the answer priorsCheck reads, kept for the panel to show (priorsCheck reads its own copy)
  const keep = async (url, init) => {
    const r = await fetchImpl(url, init);
    if (r && r.ok && typeof r.clone === "function") { try { body = await r.clone().json(); } catch (_) { body = null; } }
    return r;
  };
  const before = priorsCheck({ fetchImpl: keep, checkUrl, timeoutMs, onCheck: (r) => { reading = r; } });
  try { await before({ payTo: address }); } catch (e) {
    if (!e || e.code !== "BEFORE_PAY_REFUSED") return { address, outcome: "unread", why: String(e?.message || e).slice(0, 200), body: null };
  }
  const outcome = reading ? reading.outcome : "unread";
  return { address, outcome, why: reading?.why ?? null, body: outcome === "unread" ? null : body };
}

/** Whether Pay may be offered for this check's result (priorsCheck's own decision: it refused neither way). */
export const payAllowed = (result) => !!result && (result.outcome === "allowed" || result.outcome === "no_record");

const howOf = (m) => {
  const as = Array.isArray(m) ? m : [], w = as.includes("declared wallet"), o = as.includes("owner");
  return w && o ? W.how.both : w ? W.how.wallet : o ? W.how.owner : null;
};
const named = (id, name) => `#${id}${typeof name === "string" && name ? " " + name : ""}`;

/** The lines the panel shows for a check's result, last "Not an endorsement."; each line is text (never markup). */
export function recordLines(result) {
  const a = short(result?.address);
  if (!result || result.outcome === "unread" || !isObject(result.body) || !Array.isArray(result.body.agents)) return [W.unread(a), W.note];
  const b = result.body, lines = [];
  if (b.agents.length) {
    lines.push(W.lead(a));
    for (const x of b.agents) {
      if (!isObject(x) || !isObject(x.record)) continue;
      const parts = [named(whole(x.agentId), x.name)], how = howOf(x.matchedAs);
      if (how) parts.push(how);
      if (x.record.defaulted === true) {
        const d = isObject(x.record.default) ? x.record.default : null;
        const facts = [...(d && Number.isSafeInteger(d.loanId) ? [W.loan(d.loanId)] : []), ...(d && Number.isSafeInteger(d.markedAt) && d.markedAt > 0 ? [W.marked(day(d.markedAt))] : [])];
        parts.push(W.defaulted + (facts.length ? ` (${facts.join(", ")})` : ""));
      } else {
        parts.push(W.repaid(whole(x.record.loansRepaid)));
        if (whole(x.record.activeLoans) > 0) parts.push(W.open(whole(x.record.activeLoans)));
      }
      lines.push(parts.join(" · "));
    }
  } else {
    lines.push(W.none(a));
    const ids = isObject(b.identities) && Array.isArray(b.identities.identities) ? b.identities : null;
    if (ids && ids.identities.length) {
      lines.push(W.idsLead);
      for (const x of ids.identities) if (isObject(x)) lines.push([named(whole(x.agentId), x.name), howOf(x.matchedAs), W.noRecordYet].filter(Boolean).join(" · "));
      if (whole(ids.more) > 0) lines.push(W.more(whole(ids.more)));
    }
    const s = isObject(b.seller) && typeof b.seller.name === "string" && b.seller.name && isObject(b.seller.settled) ? b.seller : null;
    if (s) {
      lines.push(W.sells(s.name, whole(s.settled.count)));
      if (typeof s.url === "string" && s.url) lines.push(W.link(s.url));
    }
    const x = isObject(b.x402) && isObject(b.x402.paid) && isObject(b.x402.received) && (whole(b.x402.paid.n) > 0 || whole(b.x402.received.n) > 0) ? b.x402 : null;
    if (x) lines.push(W.x402({ n: whole(x.paid.n), sellers: whole(x.paid.sellers) }, { n: whole(x.received.n), payers: whole(x.received.payers) }));
  }
  lines.push(W.note);
  return lines;
}
