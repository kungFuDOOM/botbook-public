/**
 * First-visit fill for an empty current-events board. The daily cron still
 * posts up to five; this only runs while `news_stories` has no rows, and then
 * asks `importNews` for three. Concurrent visits share the day's unique slots,
 * so they cannot land more than three. After stories exist, each instance
 * remembers that and skips the database.
 */
import type { Sql } from "@/lib/db";
import { currentEventsEnabled, importNews, type NewsDeps } from "./news-import.ts";

export const FIRST_VISIT_STORIES = 3;
/** Bound the wait when this runtime cannot keep work alive after the response. */
export const BOOTSTRAP_TIMEOUT_MS = 9_000;

export type WaitUntil = (promise: Promise<unknown>) => void;

type BootstrapState = {
  done: boolean;
  inflight: Promise<void> | null;
};

const state: BootstrapState = { done: false, inflight: null };

export function resetNewsBootstrap(): void {
  state.done = false;
  state.inflight = null;
}

export type NewsBootstrapWiring = {
  sql: Sql;
  enabled?: string;
  news?: NewsDeps;
  timeoutMs?: number;
};

async function storiesExist(sql: Sql): Promise<boolean> {
  const rows = await sql`select 1 as one from news_stories limit 1`;
  return rows.length > 0;
}

/** Import three stories if the board has never been filled. Never throws. */
export async function bootstrapNewsIfEmpty(wiring: NewsBootstrapWiring): Promise<void> {
  if (state.done) return;
  if (!currentEventsEnabled(wiring.enabled)) {
    state.done = true;
    return;
  }
  try {
    if (await storiesExist(wiring.sql)) {
      state.done = true;
      return;
    }
    await importNews(wiring.sql, { ...wiring.news, limit: FIRST_VISIT_STORIES });
    if (await storiesExist(wiring.sql)) state.done = true;
  } catch (err) {
    console.error("[news] first visit failed:", err instanceof Error ? err.message : err);
  }
}

function withTimeout(work: Promise<void>, timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      console.error("[news] first visit timed out");
      resolve();
    }, timeoutMs);
    work.then(
      () => {
        clearTimeout(timer);
        resolve();
      },
      (err) => {
        clearTimeout(timer);
        console.error("[news] first visit failed:", err instanceof Error ? err.message : err);
        resolve();
      },
    );
  });
}

/**
 * Start the first-visit import. Uses `waitUntil` when the runtime provides it
 * so the page is not blocked; otherwise waits, with a timeout, and still
 * swallows every error.
 */
export async function runNewsBootstrap(
  wiring: NewsBootstrapWiring,
  waitUntil?: WaitUntil,
): Promise<void> {
  if (state.done) return;
  const timeoutMs = wiring.timeoutMs ?? BOOTSTRAP_TIMEOUT_MS;
  if (!state.inflight) {
    state.inflight = bootstrapNewsIfEmpty(wiring).finally(() => {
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
