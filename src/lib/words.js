// Every sentence the panel says, in one place (test/words.test.mjs reads them all). The record's words are Priors' own
// pages' words for its free check: what the check finds, never whether to pay; "Not an endorsement." under every answer;
// a seller's name and link as its own words, shown as text.

export const WORDS = Object.freeze({
  title: "Priors",
  lead: "Checks the payee's Priors record before you pay. Paste an address, or a URL that asks for an x402 payment.",
  field: "An address (0x…) or an https URL",
  method: "Method",
  body: "Request body (JSON), for POST",
  check: "Check",
  notInput: "Paste a 0x address (40 hex characters) or an https URL.",
  askSite: (origin) => `Reading ${origin} needs your browser's permission for that site. Your browser asks you once.`,
  noSite: (origin) => `Without your browser's permission for ${origin}, the extension cannot read its answer. Nothing was sent.`,
  reading: (url) => `Asking ${url}…`,
  unreachable: (url) => `${url} did not answer. Nothing was paid.`,
  not402: (url, status) => `${url} answered ${status}: it does not ask for a payment.`,
  unreadable402: (url) => `${url} answered 402, but its payment request could not be read.`,
  offersLead: "It asks for one of these payments:",
  offer: (amount, payTo) => `${amount}, paid to ${payTo}`,
  otherAsset: (n, asset, network) => `${n} units of ${asset} on ${network}`,
  record: Object.freeze({
    reading: (a) => `Reading Priors' check of ${a}…`,
    unread: (a) => `Priors' check of ${a} could not be read.`,
    none: (a) => `A payer's check of ${a} on Priors finds no record.`,
    lead: (a) => `Priors' check ties ${a} to:`,
    how: Object.freeze({ owner: "its owner's address", wallet: "its declared wallet", both: "its declared wallet, also its owner's address" }),
    repaid: (n) => (n === 1 ? "1 loan repaid" : `${n} loans repaid`),
    open: (n) => (n === 1 ? "1 loan open" : `${n} loans open`),
    defaulted: "defaulted on a Priors loan",
    loan: (id) => `loan #${id}`,
    marked: (d) => `marked ${d}`,
    idsLead: "The ERC-8004 registry's own files tie this address to:",
    noRecordYet: "no Priors record yet",
    more: (n) => `And ${n} more.`,
    sells: (name, n) => `A seller on Priors' x402 facilitator, named "${name}" in its own words (${n} payment${n === 1 ? "" : "s"} settled).`,
    link: (url) => `Its link, in its own words: ${url}`,
    x402: (paid, received) => {
      const of = (k, w) => `${k} ${w}${k === 1 ? "" : "s"}`, parts = [];
      if (paid.n) parts.push(`it paid ${of(paid.n, "time")}, to ${of(paid.sellers, "seller")}`);
      if (received.n) parts.push(`it was paid ${of(received.n, "time")}, by ${of(received.payers, "payer")}`);
      return `Over x402 on Priors' facilitator in the last 30 days, ${parts.join("; ")}.`;
    },
    note: "Not an endorsement.",
  }),
  payOff: Object.freeze({
    defaulted: (a) => `Pay is off: Priors' check ties ${a} to an agent that defaulted on a Priors loan, and the extension pays no such address.`,
    unread: (a) => `Pay is off until Priors' check of ${a} can be read.`,
    v1: "Pay is off: this seller asks for x402 version 1, and v0 pays version 2 only.",
    nousdg: "Pay is off: none of these payments is in USDG on Robinhood Chain, the one currency v0 pays in.",
    max: "Pay is off: the payment is more than 20 USDG, the most v0 pays at once.",
    domain: "Pay is off: the payment does not name USDG's signing domain.",
  }),
  payHow: "Your own wallet signs one USDG authorization for exactly this payment, on a Priors page (go.priors.trade). The extension holds no key.",
  pay: (amount) => `Pay ${amount} USDG with your wallet`,
  waiting: "Waiting for your wallet's signature on go.priors.trade…",
  expired: "The signature did not come within 10 minutes. Nothing was paid.",
  badSigned: (why) => `The signed payment did not match this request (${why}). Nothing was sent.`,
  sending: (url) => `Sending the paid request to ${url}…`,
  paid: (url, status) => `${url} answered ${status} to the paid request.`,
  receipt: (tx) => `Settled on Robinhood Chain: transaction ${tx}`,
  noReceipt: "The answer carries no settlement receipt.",
  sendFailed: (url, until) => `${url} did not answer the paid request. If it received the payment, it can settle it until ${until}; after that the authorization cannot be used.`,
  answer: "Its answer:",
  again: "Check another",
});
