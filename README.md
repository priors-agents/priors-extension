# Priors for Chrome (v0: Pay and Check)

A Manifest V3 extension with a side panel. It checks the payee's Priors record before you pay, and pays an x402
seller in USDG on Robinhood Chain from your own wallet.

Priors is a public credit record for ERC-8004 agents on Robinhood Chain: the loans an agent took from Priors' pool,
repaid or defaulted, read from the chain. Its free check (`https://priors.trade/api/check`) says what that record is
for an address. It is a ledger fact, not a judgement: every answer in the panel ends with "Not an endorsement."

## What it does

- **Check.** Paste an address, or an https URL. For a URL, the panel asks the seller once and reads its 402: the
  payments it asks for, each payee's address, and Priors' check of each payee (its agents and their loans repaid, or
  "no record"; an ERC-8004 identity or a seller on Priors' x402 facilitator is named in its own words, as text, with
  its x402 counts there). A check that cannot be read says "could not be read", never "no record".
- **Pay.** For USDG on Robinhood Chain (x402 v2, the `exact` scheme, EIP-3009), at most 20 USDG at once. The panel
  opens a Priors page, `https://go.priors.trade/ext-relay`. That page finds your browser wallet (EIP-6963), shows the
  amount, the payee's address, its record and the currency, and asks your wallet to sign one authorization for exactly
  that payment, valid for at most 600 seconds. It hands only the signed payment back to the extension, which checks it
  against what the panel showed and sends the paid request to the seller. The seller's answer and its settlement
  receipt show in the panel.
- **The refusal rule** is the published `@priors/x402` package's `priorsCheck`, bundled in: no Pay for an address
  tied to an agent that defaulted on a Priors loan, and no Pay while the check cannot be read. A payee with no record
  can be paid; the panel says it has none.

## What it does not do

- It holds no key and signs nothing itself: your wallet signs, on the relay page.
- It is not a wallet for other sites: no `window.ethereum`, no content scripts, nothing injected into the pages you
  visit, and it reads none of them.
- No `proxy` permission, no `tabs`, no `webRequest`, no access to every site at install.
- It pays nothing but USDG on Robinhood Chain, and no x402 version 1 seller (the panel shows those offers and their
  payees' records, with Pay off).
- It does not decide for you. Priors' check states what Priors' ledger holds; whether to pay is yours.
- No sign-in to a Priors Go mode account in v0 (that needs Priors' sign-in provider to allow this extension's origin).

## Permissions, and why

| Permission | Why |
|---|---|
| `storage` | `chrome.storage.session`: a payment waiting for its signature (in memory; unused after 10 minutes, and cleared the next time the panel opens or the extension's background runs) |
| `sidePanel` | the panel |
| host `https://priors.trade/*` | Priors' check of a payee (`/api/check`) |
| optional host `https://*/*` | each seller's origin, asked at first use, inside your click: to read its 402 and send the paid request |
| `externally_connectable`: `https://go.priors.trade/*`, `https://priors.trade/*` | only Priors' relay page can send the extension messages |

The manifest's `key` is a public key. It fixes the unpacked extension's id, `ahneioplljplfgpacmmnjeeepniilleb`. The
Chrome Web Store package (`npm run zip:store`) leaves it out, and the store gives the item its own id,
`dhlddlidmbajlfkiijfbikbfbgckndic`. The relay page answers these two ids and no other (since 2026-12-17 for the store's).

## Status

The relay page is on go.priors.trade since 2026-12-16 (go.priors.trade/ext-relay): Check and Pay both work. Version
0.1.1 was sent to the Chrome Web Store for review on 2026-12-17; it is not listed yet. Until then, install it from the
release zip.

## Install (unpacked)

The v0.1.1 release has the zip ready to unzip:
[releases/tag/v0.1.1](https://github.com/priors-agents/priors-extension/releases/tag/v0.1.1) (its sha256 is in the
release notes). To build it yourself instead:

```sh
npm ci
npm run build          # dist/, the unpacked extension
npm run zip            # or priors-extension-0.1.1.zip of dist/, to unzip somewhere
```

Then `chrome://extensions`, Developer mode on, "Load unpacked", and pick `dist/` (or the unzipped folder). The toolbar
button opens the panel. Chrome 116 or later.

For the Chrome Web Store, `npm run zip:store` writes priors-extension-0.1.1-store.zip: the same files as `dist/`, with
the manifest's `key` left out. `dist/` keeps it, so an unpacked install keeps its id.

## Tests

```sh
npm test               # node --test: reading a 402, the check's states and its refusal rule, the relay messages,
                       # the manifest's permissions and icons, the store package (no key, the icons in it),
                       # the constants against @priors/x402, the words
npm run test:browser   # Playwright: Chromium loads dist/ unpacked, renders the panel, runs Check and Pay end to end
```

The browser test answers every request itself (Priors' check, a stub seller, a stub relay page with a fixed
signature) and resolves every other host nowhere: nothing leaves the machine, no key signs anything. Chrome's prompt
for a seller's origin cannot be clicked in a headless browser, so the copy of `dist/` it loads lists the stub seller's
origin as granted at install. `PRIORS_SHOTS=<dir>` keeps a screenshot of each state.

## Layout

```
manifest.json         the extension's manifest
src/background.js     the service worker: opens the panel, answers the relay page
src/panel.*           the side panel
src/lib/              constants, 402 reading, the check, the relay messages, the words
icons/                the toolbar and store icons (16, 32, 48 and 128 px)
build.mjs             esbuild bundle into dist/ (unminified), --zip, --store
test/                 node --test; test/browser/ for Playwright
```

## License

MIT. See [LICENSE](LICENSE) and [PRIVACY.md](PRIVACY.md).
