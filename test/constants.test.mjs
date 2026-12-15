// The extension's constants are the published @priors/x402's own: what it pays, where it checks, how long a signature lasts.
import test from "node:test";
import assert from "node:assert/strict";
import { robinhood, MAX_VALIDITY_SECONDS as PKG_MAX_VALIDITY, CHECK_API as PKG_CHECK_API, formatUsdg } from "@priors/x402";
import { NETWORK, CHAIN_ID, USDG, USDG_DECIMALS, MAX_VALIDITY_SECONDS, CHECK_API } from "../src/lib/constants.js";
import { usdg, short } from "../src/lib/format.js";

test("Robinhood Chain, USDG and its decimals, the 600 s cap and the check's URL are @priors/x402's", () => {
  assert.equal(NETWORK, robinhood.network);
  assert.equal(CHAIN_ID, robinhood.chainId);
  assert.equal(USDG, robinhood.usdg);
  assert.equal(USDG_DECIMALS, robinhood.usdgDecimals);
  assert.equal(MAX_VALIDITY_SECONDS, PKG_MAX_VALIDITY);
  assert.equal(CHECK_API, PKG_CHECK_API);
});

test("USDG amounts as @priors/x402's formatUsdg writes them; addresses as Priors' pages shorten them", () => {
  for (const v of ["0", "1", "50000", "1000000", "12345678", "20000000", "100000"]) assert.equal(usdg(v), formatUsdg(BigInt(v)), v);
  assert.equal(usdg("-1"), "?"); assert.equal(usdg("0.5"), "?");
  assert.equal(short("0x9492510d0c0bb1ed2c9d1d7c5f7f1ff0e7d58cf8"), "0x9492…8cf8");
});
