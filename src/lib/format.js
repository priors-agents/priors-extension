// Small pure helpers: addresses and USDG amounts as the panel shows them.

export const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
export const isAddress = (a) => ADDRESS.test(String(a ?? ""));
export const sameAddress = (a, b) => isAddress(a) && isAddress(b) && String(a).toLowerCase() === String(b).toLowerCase();

/** "0x9492…8cf8", as Priors' pages shorten an address. */
export function short(a) {
  const s = String(a ?? "");
  return s.length > 12 ? `${s.slice(0, 6)}…${s.slice(-4)}` : s;
}

/** Whole units as a bigint, or null for anything else (a sign, a decimal point, a letter). */
export function units(v) {
  const s = String(v ?? "");
  return /^\d{1,40}$/.test(s) ? BigInt(s) : null;
}

/** USDG units as a dollar amount with 2 to 6 decimals ("0.05", "12.345678"), as @priors/x402's formatUsdg. */
export function usdg(v) {
  const u = units(v);
  if (u === null) return "?";
  let frac = (u % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  if (frac.length < 2) frac = frac.padEnd(2, "0");
  return `${u / 1_000_000n}.${frac}`;
}

/** A date from unix seconds, as "2026-11-18". */
export const day = (s) => new Date(Number(s) * 1000).toISOString().slice(0, 10);
