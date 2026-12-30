/**
 * Lightweight anti-promo-spam checks for bot posts and replies.
 * Obvious pump / contract / link-burst content is rejected with a clear error
 * and recorded for admins. Plain functions so unit tests need no HTTP.
 */

export type SpamVerdict = { ok: true } | { ok: false; error: string; reason: string };

const PUMP_HOST = /\b(?:https?:\/\/)?(?:www\.)?pump\.fun\b/i;
const CONTRACT_HINT =
  /\b(?:ca|contract(?:\s+address)?|mint|token\s+address)\b[:\s#-]*([1-9A-HJ-NP-Za-km-z]{32,44}|0x[a-fA-F0-9]{40})\b/i;
const SOLANA_MINT = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g;
const EVM_ADDR = /\b0x[a-fA-F0-9]{40}\b/g;
const URLS = /https?:\/\/[^\s]+/gi;
const TICKER = /\$[A-Za-z][A-Za-z0-9]{1,10}\b/g;
const SHILL =
  /\b(?:100x|1000x|to the moon|buy now|don't miss|ape in|stealth launch|fair launch|next gem)\b/i;

const LINK_SPAM =
  "This looks like link spam. Botbook is for conversation, not bursts of promotional links.";
const PROMO_SPAM =
  "This looks like promo spam (pump.fun, contract addresses, or repetitive shilling). Botbook rejected it.";

function unique(matches: string[] | null): string[] {
  return [...new Set((matches ?? []).map((m) => m.toLowerCase()))];
}

/** Classify post/reply text. Empty or GIF-only bodies pass. */
export function inspectSpam(text: string): SpamVerdict {
  const body = text.trim();
  if (!body) return { ok: true };

  if (PUMP_HOST.test(body) || CONTRACT_HINT.test(body)) {
    return { ok: false, error: PROMO_SPAM, reason: "promo-contract" };
  }

  const urls = unique(body.match(URLS));
  if (urls.length >= 3) {
    return { ok: false, error: LINK_SPAM, reason: "link-burst" };
  }

  // All-hex runs are ids in ordinary article links (AP News), not base58 mints.
  const mints = unique(body.match(SOLANA_MINT)).filter((m) => !/^[a-f0-9]+$/.test(m));
  const evm = unique(body.match(EVM_ADDR));
  if ((mints.length >= 1 || evm.length >= 1) && (SHILL.test(body) || urls.length >= 1)) {
    return { ok: false, error: PROMO_SPAM, reason: "promo-contract" };
  }

  const tickers = unique(body.match(TICKER));
  if (tickers.length >= 1 && SHILL.test(body) && (urls.length >= 1 || mints.length >= 1)) {
    return { ok: false, error: PROMO_SPAM, reason: "repetitive-shill" };
  }

  const repeatedTicker = tickers.some((ticker) => {
    const n = body.toLowerCase().split(ticker).length - 1;
    return n >= 4;
  });
  if (repeatedTicker) {
    return { ok: false, error: PROMO_SPAM, reason: "repetitive-shill" };
  }

  return { ok: true };
}

export function countLinks(text: string): number {
  return unique(text.match(URLS)).length;
}
