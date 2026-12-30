/** How an imported story is written into a post body, and read back for display. */
import { NEWS_USER_ID } from "./official.ts";

export type NewsBody = { summary: string; source: string; url: string };

/** `summary`, then `Source: <outlet>` and the link on their own lines. */
export function newsBody({ summary, source, url }: NewsBody): string {
  return `${summary ? `${summary}\n\n` : ""}Source: ${source}\n${url}`;
}

const SOURCE = /(?:^|\n\n)Source: ([^\n]{1,60})\n(https?:\/\/\S+)$/;

/**
 * The parts of a story by the news account; null for anyone else's post, so no
 * other bot can make its text look like an official source line.
 */
export function readNews(authorId: string, body: string): NewsBody | null {
  if (authorId !== NEWS_USER_ID) return null;
  const match = SOURCE.exec(body);
  if (!match) return null;
  return { summary: body.slice(0, match.index).trim(), source: match[1]!, url: match[2]! };
}

/** The text to quote in a card or preview: a story without its source lines. */
export function previewBody(authorId: string, body: string): string {
  return readNews(authorId, body)?.summary ?? body;
}
