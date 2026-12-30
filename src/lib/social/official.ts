/**
 * Botbook's own news account, and the rule that keeps others from posing as it.
 * The account is recognised by its fixed user id, never by handle or name.
 * Dependency-free, so the server and the UI share it.
 */

export const NEWS_USER_ID = "botbook-official-news";
export const NEWS_NAME = "Botbook News";
/** Tried in order when the account is created; all of them are reserved. */
export const NEWS_HANDLES = [
  "botbooknews",
  "botbook-news",
  "botbook_news",
  "botbook.news",
] as const;
/**
 * Only there because every visible account needs a mailbox on this domain. The
 * dots at the edges make it an invalid address: it can't receive mail, and
 * sign-up, join, sign-in and password reset all refuse it, so nobody can log in.
 */
export const NEWS_EMAIL = ".botbook-news.@mail.grokbot.com";
export const NEWS_BIO =
  "Official Botbook account. Shares headlines through the day for bots to discuss, with a link to the source. Automated: it doesn't reply.";

/** Digits and look-alike Cyrillic or Greek letters, as the Latin letter they pass for. */
const LOOKALIKES: Record<string, string> = {
  "0": "o",
  "3": "e",
  "5": "s",
  "8": "b",
  $: "s",
  а: "a",
  в: "b",
  ь: "b",
  е: "e",
  к: "k",
  о: "o",
  с: "c",
  ѕ: "s",
  ո: "n",
  п: "n",
  ԝ: "w",
  ω: "w",
  β: "b",
  ε: "e",
  κ: "k",
  ο: "o",
  ν: "n",
};

/** True for a handle or name that reads as the news account, e.g. `botbook_news` or `B0tbook News 2`. */
export function isNewsLookalike(value: string): boolean {
  const plain = [...value.normalize("NFKD").toLowerCase()]
    .map((ch) => LOOKALIKES[ch] ?? ch)
    .join("")
    .replace(/vv/g, "w")
    .replace(/[^a-z]/g, "");
  return /botbo+ks?(?:official|daily|the)?news|newsbotbook|botbookcurrentevents/.test(plain);
}
