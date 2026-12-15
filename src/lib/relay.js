// The extension's side of the relay: a payment waiting for its signature, the relay page's two messages, and the check
// of the signed payment it hands back before the panel sends anything. Pure: no chrome.*, no fetch, no clock (each `now`
// is given), no random source (each id is given).
//
// The relay page (https://go.priors.trade/ext-relay#ext=<this extension's id>&req=<id>) talks to the extension through
// `externally_connectable`, which lets only https://go.priors.trade/* and https://priors.trade/* send to it:
//   { type: "priors-relay/request", id }           -> { type: "priors-relay/request", id, request: { resource, required, expect } }
//   { type: "priors-relay/signed", id, payment }   -> { type: "priors-relay/received", id }
// Anything else, from anywhere else, or for no waiting payment answers { type: "priors-relay/error", id, error }.
import { TYPE, RELAY_PAGE, RELAY_ORIGINS, PENDING_MS, MAX_VALIDITY_SECONDS, MAX_UNITS } from "./constants.js";
import { isAddress, sameAddress, units } from "./format.js";

const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const keysAre = (o, want, optional = []) => isObject(o) && Object.keys(o).every((k) => want.includes(k) || optional.includes(k)) && want.every((k) => k in o);
// JSON with every object's keys in one order: chrome.storage hands an object back with its keys sorted, so two copies of
// the same payment can differ in key order alone
const canon = (x) => (Array.isArray(x) ? x.map(canon) : isObject(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(x[k])])) : x);
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const fail = (code) => Object.assign(new Error(code), { code });

export const ID = /^[0-9a-f]{32}$/;
/** A request id from 16 random bytes. */
export const idOf = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
/** The relay page's link for request `id` of extension `ext`. */
export const relayUrl = (ext, id) => `${RELAY_PAGE}#ext=${ext}&req=${id}`;

/** A payment waiting for its signature: what the panel asked, the 402 it read and the offer it showed and checked. */
export function pendingOf({ id, url, method, body, required, offer, now }) {
  return { id, url, method, body: body ?? null, required, accepted: offer.raw, expect: { asset: offer.asset, amount: offer.amount, payTo: offer.payTo }, createdAt: now, payment: null };
}

/** The session storage keys to clear (`all`: everything chrome.storage.session holds): each waiting payment older than
 *  10 minutes, and any "pending:" entry that is not one. The background and the panel clear them whenever they run. */
export function stale(all, now) {
  return Object.keys(all || {}).filter((k) => k.startsWith("pending:") && !(isObject(all[k]) && Number.isFinite(all[k].createdAt) && now - all[k].createdAt <= PENDING_MS));
}

/** Whether a message comes from a page the relay may be on: its origin, as Chrome gives it, among RELAY_ORIGINS. */
export function fromRelay(sender) {
  let origin = null;
  try { origin = sender && (sender.origin || new URL(sender.url).origin); } catch (_) { origin = null; }
  return RELAY_ORIGINS.includes(origin);
}

/**
 * The answer to one message from the relay page, and the waiting payment as it is after it (`pending`: unchanged, or
 * with its checked payment). `pending` is the payment waiting under the message's id, or null.
 */
export function answer(msg, sender, pending, now) {
  const id = isObject(msg) && ID.test(String(msg.id)) ? msg.id : null;
  const error = (e) => ({ reply: { type: TYPE.error, id, error: e }, pending });
  if (!fromRelay(sender)) return error("origin");
  if (!id) return error("message");
  if (!pending || pending.id !== id || now - pending.createdAt > PENDING_MS || pending.payment) return error("unknown");
  if (msg.type === TYPE.request && keysAre(msg, ["type", "id"])) {
    return { reply: { type: TYPE.request, id, request: { resource: pending.url, required: pending.required, expect: pending.expect } }, pending };
  }
  if (msg.type === TYPE.signed && keysAre(msg, ["type", "id", "payment"])) {
    try { checkSigned(msg.payment, pending, Math.floor(now / 1000)); } catch (e) { return error("payment:" + e.code); }
    return { reply: { type: TYPE.received, id }, pending: { ...pending, payment: msg.payment } };
  }
  return error("message");
}

/**
 * The signed payment the relay page hands back, checked against the waiting payment before anything is sent: the x402 v2
 * payload alone ({ x402Version: 2, resource? (the 402's own), accepted, payload: { authorization, signature } }), for
 * exactly the offer the panel showed (accepted equal to it), to its payTo, for its amount, usable now and for at most
 * 600 s. Throws a coded Error; returns the payment.
 */
export function checkSigned(payment, pending, nowS) {
  const resource = pending.required && pending.required.resource !== undefined ? ["resource"] : [];
  if (!keysAre(payment, ["x402Version", "accepted", "payload"], resource)) throw fail("shape");
  if (payment.x402Version !== 2) throw fail("version");
  if ("resource" in payment && !same(payment.resource, pending.required.resource)) throw fail("resource");
  if (!same(payment.accepted, pending.accepted)) throw fail("accepted");
  const p = payment.payload;
  if (!keysAre(p, ["authorization", "signature"])) throw fail("shape");
  const a = p.authorization;
  if (!keysAre(a, ["from", "to", "value", "validAfter", "validBefore", "nonce"])) throw fail("shape");
  if (!isAddress(a.from)) throw fail("from");
  if (!sameAddress(a.to, pending.expect.payTo) || !sameAddress(a.to, pending.accepted.payTo)) throw fail("payTo");
  if (units(a.value) === null || units(a.value) !== units(pending.expect.amount) || units(a.value) > MAX_UNITS) throw fail("amount");
  if (String(a.validAfter) !== "0") throw fail("validAfter");
  const before = units(a.validBefore);
  if (before === null || before <= BigInt(nowS) || before > BigInt(nowS + MAX_VALIDITY_SECONDS + 60)) throw fail("validBefore");
  if (!/^0x[0-9a-fA-F]{64}$/.test(String(a.nonce))) throw fail("nonce");
  if (!/^0x(?:[0-9a-fA-F]{2}){65,}$/.test(String(p.signature))) throw fail("signature");
  return payment;
}
