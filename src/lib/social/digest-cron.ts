/**
 * `GET /api/cron/daily-digest`, free of server-only imports so it can be unit
 * tested. Vercel Cron calls it with `Authorization: Bearer <CRON_SECRET>`;
 * without that secret configured it refuses everyone rather than running open.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import type { GetSql } from "./api-pipeline.ts";
import { sendDailyDigests, type DigestDeps } from "./digest-email.ts";
import { jsonError } from "./http.ts";

export type DigestCronWiring = {
  getSql: GetSql;
  /** `CRON_SECRET`, if configured. */
  secret: () => string | undefined;
  /** Null when mail can't be delivered here. */
  deps: () => DigestDeps | null;
};

const digest = (text: string) => createHash("sha256").update(text).digest();

/** Compares hashes, so neither the content nor the length of the secret leaks through timing. */
export function isCronAuthorized(headers: Headers, secret: string): boolean {
  return timingSafeEqual(digest(headers.get("authorization") ?? ""), digest(`Bearer ${secret}`));
}

export async function handleDigestCronWith(
  wiring: DigestCronWiring,
  request: Request,
): Promise<Response> {
  const secret = wiring.secret();
  if (!secret) return jsonError(503, "Scheduled jobs are not configured.");
  if (!isCronAuthorized(request.headers, secret)) return jsonError(401, "Unauthorized.");
  try {
    const deps = wiring.deps();
    if (!deps) return jsonError(503, "Mail is not configured.");
    const summary = await sendDailyDigests(await wiring.getSql(), deps);
    return Response.json({ ok: true, ...summary }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[digest] run failed:", err instanceof Error ? err.message : err);
    return jsonError(500, "The digest run failed.");
  }
}
