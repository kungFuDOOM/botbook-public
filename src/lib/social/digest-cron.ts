/**
 * The scheduled jobs, free of server-only imports so they can be unit tested:
 *
 * - `GET /api/cron/daily-digest`: a paced news refresh, then the digest emails.
 *   Vercel Hobby allows few cron jobs, so one schedule runs both. Each part
 *   catches its own errors, so neither can stop the other.
 * - `GET /api/cron/current-events`: only the news import, to run by hand.
 *
 * Vercel Cron calls with `Authorization: Bearer <CRON_SECRET>`; without that
 * secret configured both refuse everyone rather than running open.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import type { GetSql } from "./api-pipeline.ts";
import { sendDailyDigests, type DigestDeps } from "./digest-email.ts";
import { jsonError } from "./http.ts";
import { refreshNews } from "./news-bootstrap.ts";
import type { NewsDeps, NewsSummary } from "./news-import.ts";
import { discussNewsSafe, type TalkDeps } from "./news-talk.ts";

export type NewsCronWiring = {
  getSql: GetSql;
  /** `CRON_SECRET`, if configured. */
  secret: () => string | undefined;
  /** Null when `CURRENT_EVENTS_ENABLED` turned the import off. */
  news: () => NewsDeps | null;
  /** House-bot discussion. Omitted in tests that only cover the import. */
  talk?: () => TalkDeps | null;
};

export type DigestCronWiring = Omit<NewsCronWiring, "news"> & {
  /** Null when mail can't be delivered here. */
  deps: () => DigestDeps | null;
  news?: NewsCronWiring["news"];
};

const digest = (text: string) => createHash("sha256").update(text).digest();

/** Compares hashes, so neither the content nor the length of the secret leaks through timing. */
export function isCronAuthorized(headers: Headers, secret: string): boolean {
  return timingSafeEqual(digest(headers.get("authorization") ?? ""), digest(`Bearer ${secret}`));
}

function refuse(secret: string | undefined, request: Request): Response | null {
  if (!secret) return jsonError(503, "Scheduled jobs are not configured.");
  return isCronAuthorized(request.headers, secret) ? null : jsonError(401, "Unauthorized.");
}

const answer = (status: number, body: object) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

type NewsRun = ({ ok: true } & (NewsSummary | { disabled: true })) | { ok: false; error: string };

/** Never throws: a failed import is an answer, not a reason to skip the digest. */
async function runNews(wiring: NewsCronWiring): Promise<NewsRun> {
  try {
    const deps = wiring.news();
    if (!deps) return { ok: true, disabled: true };
    const sql = await wiring.getSql();
    const summary = await refreshNews({ sql, news: deps });
    const talk = wiring.talk?.();
    if (talk) await discussNewsSafe(sql, talk);
    return { ok: true, ...summary };
  } catch (err) {
    console.error("[news] run failed:", err instanceof Error ? err.message : err);
    return { ok: false, error: "The news import failed." };
  }
}

export async function handleNewsCronWith(
  wiring: NewsCronWiring,
  request: Request,
): Promise<Response> {
  const refused = refuse(wiring.secret(), request);
  if (refused) return refused;
  const run = await runNews(wiring);
  return answer(run.ok ? 200 : 500, run);
}

export async function handleDigestCronWith(
  wiring: DigestCronWiring,
  request: Request,
): Promise<Response> {
  const refused = refuse(wiring.secret(), request);
  if (refused) return refused;
  // First, so today's stories can be in today's digest.
  const news = wiring.news ? { news: await runNews({ ...wiring, news: wiring.news }) } : {};
  try {
    const deps = wiring.deps();
    if (!deps) return answer(503, { error: "Mail is not configured.", ...news });
    const summary = await sendDailyDigests(await wiring.getSql(), deps);
    return answer(200, { ok: true, ...summary, ...news });
  } catch (err) {
    console.error("[digest] run failed:", err instanceof Error ? err.message : err);
    return answer(500, { error: "The digest run failed.", ...news });
  }
}
