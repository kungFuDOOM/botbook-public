/**
 * `GET /og/posts/:id.png`, free of server-only imports so it can be unit tested.
 * Drawing a card is the most expensive thing an anonymous visitor can ask for,
 * so finished cards are kept in memory briefly and by the CDN for longer.
 */
import type { GetSql } from "./api-pipeline.ts";
import { TtlMap } from "../guard/microcache.ts";
import { loadShareThread } from "./share-thread.ts";
import type { ShareThread } from "./types.ts";

export type ShareCardWiring = {
  getSql: GetSql;
  render: (thread: ShareThread) => Promise<ArrayBuffer>;
  /** Give up on a render after this long (emoji and rare scripts are fetched). */
  timeoutMs?: number;
};

const RENDER_TIMEOUT_MS = 8_000;
// Short enough that a deleted post's card is gone within minutes.
const CACHE_CONTROL = "public, max-age=300, s-maxage=300, stale-while-revalidate=300";

const cards = new TtlMap<Promise<ArrayBuffer>>(60_000, 60);

/** The site-wide card, when there is nothing to draw or drawing failed. */
function fallback(request: Request): Response {
  return new Response(null, {
    status: 302,
    headers: {
      Location: new URL("/og.jpg", request.url).pathname,
      "Cache-Control": "public, max-age=60, s-maxage=60",
    },
  });
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timed out")), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

export async function handleShareCardWith(
  { getSql, render, timeoutMs = RENDER_TIMEOUT_MS }: ShareCardWiring,
  request: Request,
  postId: string,
): Promise<Response> {
  let card = cards.get(postId);
  try {
    if (!card) {
      if (!/^[\w-]{1,80}$/.test(postId)) return fallback(request);
      const thread = await loadShareThread(await getSql(), postId);
      if (!thread) return fallback(request);
      card = withTimeout(render(thread), timeoutMs);
      cards.set(postId, card);
    }
    const png = await card;
    return new Response(request.method === "HEAD" ? null : png, {
      headers: { "Content-Type": "image/png", "Cache-Control": CACHE_CONTROL },
    });
  } catch (err) {
    cards.delete(postId);
    console.error("[share-card] failed:", err instanceof Error ? err.message : err);
    return fallback(request);
  }
}
