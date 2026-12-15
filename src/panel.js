// The side panel: Check (an address, or a URL that answers 402) and Pay (USDG, signed by the person's own wallet on the
// relay page, then the paid request sent from here). Every sentence comes from lib/words.js and is set as text.
import { WORDS } from "./lib/words.js";
import { read402, payees, usdgOffer, payBlock, toBase64, fromBase64 } from "./lib/offers.js";
import { checkPayee, payAllowed, recordLines } from "./lib/check.js";
import { pendingOf, relayUrl, idOf, checkSigned, stale } from "./lib/relay.js";
import { isAddress, sameAddress, short, usdg, units } from "./lib/format.js";
import { USDG, NETWORK, PENDING_MS } from "./lib/constants.js";

const $ = (id) => document.getElementById(id);
const text = (id, s) => { $(id).textContent = s; };
const show = (id, on) => { $(id).hidden = !on; };

text("lead", WORDS.lead);
text("q-label", WORDS.field);
text("method-label", WORDS.method);
text("body-label", WORDS.body);
text("check", WORDS.check);
text("offers-lead", WORDS.offersLead);
text("pay-how", WORDS.payHow);
text("result-answer", WORDS.answer);
$("method").addEventListener("change", () => { const post = $("method").value === "POST"; show("body", post); show("body-label", post); });
// a payment left waiting by a panel closed before its signature came: cleared once its 10 minutes are over
chrome.storage.session.get(null).then((all) => { const old = stale(all, Date.now()); if (old.length) return chrome.storage.session.remove(old); }).catch(() => {});

let run = 0; // each Check starts a new run; an older run's answers are dropped
let current = null; // { url, method, body, read, offer }

function reset() {
  run++;
  current = null;
  text("status", "");
  show("offers", false); $("offer-list").replaceChildren();
  $("records").replaceChildren();
  show("pay", false); show("pay-btn", false); show("pay-off", false);
  show("result", false);
}
const say = (s) => text("status", s);

/** A record block for `address`: "Reading…" until the check answers, then its lines (text only). */
function recordBlock(address) {
  const box = document.createElement("div");
  box.className = "card record";
  box.dataset.payee = address.toLowerCase();
  const p = document.createElement("p");
  p.textContent = WORDS.record.reading(short(address));
  box.append(p);
  $("records").append(box);
  return (result) => {
    const lines = recordLines(result);
    box.replaceChildren(...lines.map((l, i) => { const x = document.createElement("p"); x.textContent = l; if (i === lines.length - 1) x.className = "note"; return x; }));
    box.dataset.outcome = result.outcome;
  };
}

async function checkAddress(address, mine) {
  const draw = recordBlock(address);
  const result = await checkPayee(address);
  if (mine !== run) return null;
  draw(result);
  return result;
}

function offerText(o) {
  if (o.network === NETWORK && sameAddress(o.asset, USDG) && units(o.amount) !== null) return WORDS.offer(`${usdg(o.amount)} USDG`, o.payTo);
  return WORDS.offer(WORDS.otherAsset(o.amount, short(o.asset), o.network), o.payTo);
}

async function readUrl(url, method, body, mine) {
  say(WORDS.reading(url));
  const init = { method, headers: { accept: "application/json, */*" }, ...(method === "POST" && body ? { body, headers: { accept: "application/json, */*", "content-type": "application/json" } } : {}) };
  let r;
  try { r = await fetch(url, init); } catch (_) { if (mine === run) say(WORDS.unreachable(url)); return; }
  const bodyText = await r.text().catch(() => "");
  if (mine !== run) return;
  const read = read402({ status: r.status, header: r.headers.get("payment-required"), bodyText });
  if (read.kind === "not402") return say(WORDS.not402(url, read.status));
  if (read.kind === "unreadable") return say(WORDS.unreadable402(url));
  say("");
  $("offer-list").replaceChildren(...read.offers.map((o) => { const li = document.createElement("li"); li.textContent = offerText(o); return li; }));
  show("offers", true);
  const checks = new Map();
  await Promise.all(payees(read).map(async (a) => { const c = await checkAddress(a, mine); if (c) checks.set(a, c); }));
  if (mine !== run) return;
  const offer = usdgOffer(read);
  current = { url, method, body: method === "POST" && body ? body : null, read, offer };
  const off = (s) => { text("pay-off", s); show("pay-off", true); show("pay", true); };
  const block = payBlock(read);
  if (block) return off(WORDS.payOff[block]);
  const c = checks.get(offer.payTo.toLowerCase());
  if (!payAllowed(c)) return off(c && c.outcome === "defaulted" ? WORDS.payOff.defaulted(short(offer.payTo)) : WORDS.payOff.unread(short(offer.payTo)));
  text("pay-btn", WORDS.pay(usdg(offer.amount)));
  show("pay-btn", true); show("pay", true);
}

$("form").addEventListener("submit", (ev) => {
  ev.preventDefault();
  reset();
  const mine = run;
  const q = $("q").value.trim();
  if (isAddress(q)) { checkAddress(q, mine); return; }
  let u = null;
  try { u = new URL(q); } catch (_) { u = null; }
  if (!u || u.protocol !== "https:" || u.username || u.password) { say(WORDS.notInput); return; }
  const method = $("method").value === "POST" ? "POST" : "GET", body = $("body").value;
  // the seller's origin, asked for at first use and inside this click (Chrome asks once; an origin already granted
  // answers at once)
  say(WORDS.askSite(u.origin));
  chrome.permissions.request({ origins: [u.origin + "/*"] }).then(
    (ok) => { if (mine !== run) return; if (ok) readUrl(u.href, method, body, mine); else say(WORDS.noSite(u.origin)); },
    () => { if (mine === run) say(WORDS.noSite(u.origin)); },
  );
});

$("pay-btn").addEventListener("click", async () => {
  if (!current || !current.offer) return;
  const mine = run, { url, method, body, read, offer } = current;
  show("pay-btn", false);
  const id = idOf(crypto.getRandomValues(new Uint8Array(16))), key = "pending:" + id;
  const pending = pendingOf({ id, url, method, body, required: read.required, offer, now: Date.now() });
  await chrome.storage.session.set({ [key]: pending });
  say(WORDS.waiting);
  const done = () => { chrome.storage.onChanged.removeListener(seen); clearTimeout(timer); chrome.storage.session.remove(key); };
  const timer = setTimeout(() => { done(); if (mine === run) say(WORDS.expired); }, PENDING_MS);
  const seen = (changes, area) => {
    if (area !== "session" || !changes[key] || !changes[key].newValue || !changes[key].newValue.payment) return;
    const payment = changes[key].newValue.payment;
    done();
    if (mine === run) send(pending, payment);
  };
  chrome.storage.onChanged.addListener(seen);
  await chrome.tabs.create({ url: relayUrl(chrome.runtime.id, id) });
});

/** The paid request: the same call again, with the signed payment as PAYMENT-SIGNATURE, checked here once more first. */
async function send(pending, payment) {
  try { checkSigned(payment, pending, Math.floor(Date.now() / 1000)); } catch (e) { say(WORDS.badSigned(e.code || "shape")); return; }
  const { url, method, body } = pending;
  say(WORDS.sending(url));
  const headers = { accept: "application/json, */*", "payment-signature": toBase64(payment), ...(body ? { "content-type": "application/json" } : {}) };
  let r;
  try { r = await fetch(url, { method, headers, ...(body ? { body } : {}) }); } catch (_) {
    say(WORDS.sendFailed(url, new Date(Number(payment.payload.authorization.validBefore) * 1000).toISOString().replace(".000Z", "Z")));
    return;
  }
  const answer = await r.text().catch(() => "");
  const receipt = r.headers.get("payment-response") ? fromBase64(r.headers.get("payment-response")) : null;
  say("");
  text("result-status", WORDS.paid(url, r.status));
  text("result-receipt", receipt && typeof receipt.transaction === "string" && receipt.transaction ? WORDS.receipt(receipt.transaction) : WORDS.noReceipt);
  text("result-body", answer.slice(0, 4000));
  show("result", true);
}
