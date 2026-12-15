# Privacy

What the Priors extension (v0) sends, keeps and does not do.

## What it sends, and to whom

- **To Priors (`https://priors.trade`):** the payee's address, when the panel checks it:
  `GET /api/check?address=<the payee's address>&source=before`. `source=before` tags the read as a check made before
  a payment; Priors counts such reads in aggregate. Nothing about you goes with it: not your wallet's address, not the
  page you were on, not the seller's URL.
- **To the seller whose URL you paste:** the request you ask for (its URL, the method, and the body you type), from
  your browser. When you pay, the same request again with the signed payment in its `PAYMENT-SIGNATURE` header. The
  signed payment names your wallet's address, as every x402 payment does, and the seller's facilitator settles it on
  Robinhood Chain, where the transfer is public.
- **To Priors' relay page (`https://go.priors.trade/ext-relay`), in your browser:** the panel opens it in a tab. The
  payment to sign (the seller's URL, its 402 and the offer the panel showed) passes to that page as messages inside
  your browser. The page reads Priors' check of the payee, as above, and hands the signed payment back to the
  extension the same way. Opening the page is an ordinary page load from go.priors.trade.

Nothing else. No analytics, no tracking, no error reports, no remote code (everything the extension runs is in its
package).

## What it keeps

- A payment waiting for its signature, in `chrome.storage.session`: in memory only, and all of it gone when the browser
  closes. The panel removes it once the paid request is sent, or after 10 minutes. If the panel was closed before
  then, the extension no longer uses it after its 10 minutes, and clears it the next time it runs (the panel opens, or
  its background starts or gets a message from the relay page).
- Nothing in `chrome.storage.local`, no list of what you checked or paid.
- The sites you allow are kept by your browser (`chrome://extensions`, the extension's details, "Site access"), where
  you can take them back.

## What it does not do

It reads none of the pages you visit, injects nothing into them, holds no key, and is not a wallet for other sites.

## Contact

contact@priors.trade
