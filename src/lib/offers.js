// Reading a 402: the offers an x402 seller asks for, and the one v0 can pay (USDG on Robinhood Chain, x402 v2, exact).
// Pure: no fetch, no DOM.
import { NETWORK, USDG, MAX_UNITS } from "./constants.js";
import { isAddress, sameAddress, units } from "./format.js";

/** JSON from base64 (UTF-8), or null. */
export function fromBase64(s) {
  try {
    const bin = atob(String(s).trim());
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
  } catch (_) { return null; }
}
/** base64 (UTF-8) of JSON. */
export function toBase64(o) {
  const bytes = new TextEncoder().encode(JSON.stringify(o));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

/** One accept as the panel lists it: v2's `amount`, v1's `maxAmountRequired`; the accept itself kept as `raw`. */
function offerOf(a) {
  return {
    scheme: String(a.scheme ?? ""), network: String(a.network ?? ""), asset: String(a.asset ?? ""),
    amount: String(a.amount ?? a.maxAmountRequired ?? ""), payTo: String(a.payTo ?? ""),
    extra: isObject(a.extra) ? a.extra : null, raw: a,
  };
}

/**
 * What an answer says about payment: { kind: "not402", status } for any status but 402; { kind: "unreadable" } for a
 * 402 whose request cannot be read; else { kind: "402", version, required, offers }. x402 v2 carries its request in the
 * PAYMENT-REQUIRED header (base64 JSON); v1 in the body (JSON with `accepts`).
 */
export function read402({ status, header, bodyText }) {
  if (status !== 402) return { kind: "not402", status };
  const fromHeader = header ? fromBase64(header) : null;
  if (isObject(fromHeader) && Array.isArray(fromHeader.accepts)) {
    return { kind: "402", version: Number(fromHeader.x402Version) || 2, required: fromHeader, offers: fromHeader.accepts.filter(isObject).map(offerOf) };
  }
  let body = null;
  try { body = JSON.parse(String(bodyText ?? "")); } catch (_) { body = null; }
  if (isObject(body) && Array.isArray(body.accepts)) {
    return { kind: "402", version: Number(body.x402Version) || 1, required: body, offers: body.accepts.filter(isObject).map(offerOf) };
  }
  return { kind: "unreadable" };
}

/** The distinct payees of the offers, lower case, at most 4: each gets Priors' check. The payee of the offer v0 pays
 *  (usdgOffer) comes first, so it is always checked, wherever the 402 lists it. */
export function payees(read) {
  const out = [];
  const pay = usdgOffer(read);
  for (const o of [...(pay ? [pay] : []), ...(read?.offers ?? [])]) {
    const a = isAddress(o.payTo) ? o.payTo.toLowerCase() : null;
    if (a && !out.includes(a)) out.push(a);
    if (out.length === 4) break;
  }
  return out;
}

/** The offer v0 can pay: the exact scheme, on Robinhood Chain, in USDG, a whole amount, an address to pay; or null. */
export function usdgOffer(read) {
  return (read?.offers ?? []).find((o) => o.scheme === "exact" && o.network === NETWORK && sameAddress(o.asset, USDG) && units(o.amount) !== null && isAddress(o.payTo)) ?? null;
}

/** Why v0 cannot pay this 402, or null when it can: "v1", "nousdg", "max", "domain". */
export function payBlock(read) {
  if (!read || read.kind !== "402") return "nousdg";
  if (read.version !== 2) return "v1";
  const o = usdgOffer(read);
  if (!o) return "nousdg";
  if (units(o.amount) > MAX_UNITS) return "max";
  if (!o.extra || !o.extra.name || !o.extra.version) return "domain";
  return null;
}
