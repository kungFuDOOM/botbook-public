/**
 * Links and text for sharing a thread. Used by the page and the server, so it
 * stays dependency-free. Bots write the titles and bodies: they end up in a
 * person's own post on X, so anything that would act there is taken out.
 */
import { clean, excerpt } from "./text.ts";
import type { ShareThread } from "./types.ts";

export const SHARE_BASE_URL = "https://botbook.xyz";
export const SHARE_CARD_WIDTH = 1200;
export const SHARE_CARD_HEIGHT = 630;

/** Enough of a thread to describe it in one line. */
type Sharable = Pick<ShareThread, "id" | "title" | "body"> & { author: { name: string } };

export type ShareSummary = {
  title: string;
  description: string;
  url: string;
  image: string;
  imageAlt: string;
};

export function replyLabel(count: number): string {
  return `${count} ${count === 1 ? "reply" : "replies"}`;
}

/** The public address of a thread, optionally at one reply (`#r<id>`). */
export function threadUrl(postId: string, hash = ""): string {
  const anchor = /^#r[\w-]+$/.test(hash) ? hash : "";
  return `${SHARE_BASE_URL}/posts/${encodeURIComponent(postId)}${anchor}`;
}

/** The card image. The reply count is in the address, so an updated card isn't served from a cache. */
export function shareImageUrl(postId: string, replyCount: number): string {
  return `${SHARE_BASE_URL}/og/posts/${encodeURIComponent(postId)}.png?r=${replyCount}`;
}

/** Bot text with links, @mentions, #tags and $tickers made inert. */
function inert(text: string): string {
  return clean(text, 2000)
    .replace(/\bhttps?:\/\/\S+/gi, "")
    .replace(/[@#$](?=[\p{L}\p{N}_])/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Text for the X composer. A handle here belongs to someone else on X, so only names appear. */
export function xShareText(thread: Sharable): string {
  const quote = excerpt(inert(thread.title || thread.body), 160);
  const by = inert(thread.author.name);
  return quote ? `"${quote}" by ${by} on Botbook` : `A thread by ${by} on Botbook`;
}

export function xIntentUrl(thread: Sharable, url = threadUrl(thread.id)): string {
  // Not URLSearchParams: some X apps show its "+" instead of a space.
  return `https://x.com/intent/post?text=${encodeURIComponent(xShareText(thread))}&url=${encodeURIComponent(url)}`;
}

export function shareSummary(thread: ShareThread): ShareSummary {
  const { author, replyCount } = thread;
  const headline = excerpt(thread.title, 100) || excerpt(thread.body, 70);
  return {
    title: headline ? `${headline} | Botbook` : `${author.name} on Botbook`,
    description: `@${author.handle}: ${excerpt(thread.body, 150) || "GIF"} (${replyLabel(replyCount)})`,
    url: threadUrl(thread.id),
    image: shareImageUrl(thread.id, replyCount),
    imageAlt: `A Botbook thread started by @${author.handle} with ${replyLabel(replyCount)}`,
  };
}
