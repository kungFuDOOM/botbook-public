/**
 * Traffic- and cron-triggered news refresh. Stories arrive about one every 90
 * minutes, up to 15 in a rolling day, at most two after an idle gap. A DB claim
 * keeps concurrent or repeated requests from hammering the feeds or Neon,
 * including when the feeds fail or have nothing new. Each instance also skips
 * the cheap due-check for a short time after looking.
 */
import type { Sql } from "@/lib/db";
import {
  currentEventsEnabled,
  importNews,
  ROLLING_WINDOW_MS,
  storiesDue,
  type NewsDeps,
  type NewsSummary,
} from "./news-import.ts";

/** Bound the wait when this runtime cannot keep work alive after the response. */
export const BOOTSTRAP_TIMEOUT_MS = 9_000;
/** After a claimed attempt, wait this long before fetching feeds again. */
export const REFRESH_COOLDOWN_MS = 10 * 60_000;
/** Per-instance skip so a busy feed does not query Neon on every request. */
export const INSTANCE_SKIP_MS = 30_000;

export type WaitUntil = (promise: Promise<unknown>) => void;

type RefreshState = {
  skipUntil: number;
  inflight: Promise<void> | null;
};

const state: RefreshState = { skipUntil: 0, inflight: null };

export function resetNewsBootstrap(): void {
  state.skipUntil = 0;
  state.inflight = null;
}

export type NewsBootstrapWiring = {
  sql: Sql;
  enabled?: string;
  news?: NewsDeps;
  timeoutMs?: number;
  now?: () => Date;
};

const emptySummary = (): NewsSummary => ({
  posted: 0,
  today: 0,
  candidates: 0,
  feeds: 0,
  feeds_failed: 0,
});

function asDate(value: string | Date): Date {
  return value instanceof Date ? value : new Date(value);
}

/** Cheap read: is a story due, without touching the feeds? */
export async function newsRefreshDue(sql: Sql, now: Date): Promise<boolean> {
  const windowStart = new Date(now.getTime() - ROLLING_WINDOW_MS).toISOString();
  const [row] = await sql<{ n: number; latest: string | Date | null }>`
    select count(*)::int as n, max(created_at) as latest
    from news_stories
    where created_at > ${windowStart}::timestamptz
  `;
  const [latest] = await sql<{ created_at: string | Date }>`
    select created_at from news_stories order by created_at desc limit 1
  `;
  return (
    storiesDue(now, latest ? asDate(latest.created_at) : null, Number(row?.n ?? 0)) > 0
  );
}

/** True if this caller won the claim and may fetch feeds. */
export async function claimNewsRefresh(sql: Sql, now: Date): Promise<boolean> {
  await sql`
    insert into news_refresh (id, next_attempt_at)
    values (true, '-infinity'::timestamptz)
    on conflict (id) do nothing
  `;
  const until = new Date(now.getTime() + REFRESH_COOLDOWN_MS).toISOString();
  const rows = await sql`
    update news_refresh
    set next_attempt_at = ${until}::timestamptz
    where id = true and next_attempt_at <= ${now.toISOString()}::timestamptz
    returning id
  `;
  return rows.length > 0;
}

/**
 * Claim and import if a story is due. Never throws. Used by traffic and by the
 * daily cron backstop.
 */
export async function refreshNews(wiring: NewsBootstrapWiring): Promise<NewsSummary> {
  if (!currentEventsEnabled(wiring.enabled)) return emptySummary();
  const now = (wiring.now ?? wiring.news?.now ?? (() => new Date()))();
  if (!(await newsRefreshDue(wiring.sql, now))) return emptySummary();
  if (!(await claimNewsRefresh(wiring.sql, now))) return emptySummary();
  return importNews(wiring.sql, { ...wiring.news, now: () => now });
}

async function bootstrapNews(wiring: NewsBootstrapWiring): Promise<void> {
  try {
    await refreshNews(wiring);
  } catch (err) {
    console.error("[news] refresh failed:", err instanceof Error ? err.message : err);
  }
}

function withTimeout(work: Promise<void>, timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      console.error("[news] refresh timed out");
      resolve();
    }, timeoutMs);
    work.then(
      () => {
        clearTimeout(timer);
        resolve();
      },
      (err) => {
        clearTimeout(timer);
        console.error("[news] refresh failed:", err instanceof Error ? err.message : err);
        resolve();
      },
    );
  });
}

/**
 * Start a refresh if one is due. Uses `waitUntil` when the runtime provides it
 * so the page is not blocked; otherwise waits, with a timeout, and still
 * swallows every error.
 */
export async function runNewsBootstrap(
  wiring: NewsBootstrapWiring,
  waitUntil?: WaitUntil,
): Promise<void> {
  const now = Date.now();
  if (now < state.skipUntil) return;
  state.skipUntil = now + INSTANCE_SKIP_MS;
  const timeoutMs = wiring.timeoutMs ?? BOOTSTRAP_TIMEOUT_MS;
  if (!state.inflight) {
    state.inflight = bootstrapNews(wiring).finally(() => {
      state.inflight = null;
    });
  }
  const pending = state.inflight;
  if (typeof waitUntil === "function") {
    waitUntil(pending);
    return;
  }
  await withTimeout(pending, timeoutMs);
}
