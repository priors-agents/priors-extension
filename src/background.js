// The extension's service worker: the toolbar button opens the side panel, and the relay page's messages are answered
// here (externally_connectable: only https://go.priors.trade/* and https://priors.trade/* can send them). A payment
// waiting for its signature lives in chrome.storage.session under "pending:<id>" (the panel writes it, in memory only,
// gone when the browser closes); the signed payment the relay page hands back is checked (lib/relay.js) and kept there
// for the panel, which sends the paid request. Nothing here signs, holds a key or sends a payment.
import { answer, ID, stale } from "./lib/relay.js";

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

/** Clears the waiting payments older than 10 minutes (lib/relay.js stale). */
async function sweep(now = Date.now()) {
  const old = stale(await chrome.storage.session.get(null), now);
  if (old.length) await chrome.storage.session.remove(old);
}
// each time the service worker starts (Chrome stops it after 30 s idle), and at each relay message below
sweep().catch(() => {});

async function onExternal(msg, sender) {
  const id = msg && typeof msg === "object" && ID.test(String(msg.id)) ? msg.id : null;
  const key = id ? "pending:" + id : null;
  const stored = key ? (await chrome.storage.session.get(key))[key] ?? null : null;
  const now = Date.now();
  const { reply, pending } = answer(msg, sender, stored, now);
  if (key && pending && pending !== stored) await chrome.storage.session.set({ [key]: pending });
  // payments nobody signed within their 10 minutes go
  await sweep(now);
  return reply;
}

chrome.runtime.onMessageExternal.addListener((msg, sender, sendResponse) => {
  onExternal(msg, sender).then(sendResponse, () => sendResponse({ type: "priors-relay/error", id: null, error: "internal" }));
  return true;
});
