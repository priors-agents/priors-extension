// What the extension pays and where it reads. Each value is @priors/x402's own (its robinhood constants and
// MAX_VALIDITY_SECONDS, its CHECK_API): test/constants.test.mjs holds them equal to the published package.

/** Robinhood Chain as x402 v2 names it, and its chain id. */
export const NETWORK = "eip155:4663";
export const CHAIN_ID = 4663;
/** USDG (Global Dollar) on Robinhood Chain: the one currency v0 pays in, by EIP-3009. */
export const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
export const USDG_DECIMALS = 6;
/** The most one payment from the panel may be: 20 USDG, in units (the relay page's own cap). */
export const MAX_UNITS = 20_000_000n;
/** The longest a signed authorization stays usable, seconds, whatever the seller's maxTimeoutSeconds. */
export const MAX_VALIDITY_SECONDS = 600;
/** Priors' free check of an address: what the panel reads before it offers to pay. */
export const CHECK_API = "https://priors.trade/api/check";
/** The Priors page that has the person's own wallet sign, and the only origins whose messages the extension takes. */
export const RELAY_PAGE = "https://go.priors.trade/ext-relay";
export const RELAY_ORIGINS = Object.freeze(["https://go.priors.trade", "https://priors.trade"]);
/** How long a payment waits for its signature on the relay page, milliseconds. */
export const PENDING_MS = 10 * 60 * 1000;
/** The message types between the extension and the relay page. */
export const TYPE = Object.freeze({ request: "priors-relay/request", signed: "priors-relay/signed", received: "priors-relay/received", error: "priors-relay/error" });
