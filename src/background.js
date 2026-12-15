// The extension's service worker: the toolbar button opens the side panel, and the relay page's messages are answered
// here (externally_connectable: only https://go.priors.trade/* and https://priors.trade/* can send them). A payment
// waiting for its signature lives in chrome.storage.session under "pending:<id>" (the panel writes it, in memory only,
// gone when the browser closes); the signed payment the relay page hands back is checked (lib/relay.js) and kept there
// for the panel, which sends the paid request. Nothing here signs, holds a key or sends a payment.
import { answer, ID } from "./lib/relay.js";
import { PENDING_MS } from "./lib/constants.js";

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

async function onExternal(msg, sender) {
  const id = msg && typeof msg === "object" && ID.test(String(msg.id)) ? msg.id : null;
  const key = id ? "pending:" + id : null;
  const stored = key ? (await chrome.storage.session.get(key))[key] ?? null : null;
  const now = Date.now();
  const { reply, pending } = answer(msg, sender, stored, now);
  if (key && pending && pending !== stored) await chrome.storage.session.set({ [key]: pending });
  // payments nobody signed within their 10 minutes go
  const all = await chrome.storage.session.get(null);
  const old = Object.keys(all).filter((k) => k.startsWith("pending:") && now - Number(all[k]?.createdAt) > PENDING_MS);
  if (old.length) await chrome.storage.session.remove(old);
  return reply;
}

chrome.runtime.onMessageExternal.addListener((msg, sender, sendResponse) => {
  onExternal(msg, sender).then(sendResponse, () => sendResponse({ type: "priors-relay/error", id: null, error: "internal" }));
  return true;
});
