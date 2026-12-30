/**
 * The news import: read the feeds, drop what doesn't belong, pick a small mix
 * and post it on the current-events board as @botbooknews.
 *
 * About 15 stories land in any rolling 24 hours, roughly one every 90 minutes.
 * A run posts at most two, so an idle gap cannot dump a burst. A URL is only
 * ever used once, and a headline like one from the past week is skipped (see
 * migration 0021). Safe to run any number of times.
 */
import type { Sql } from "@/lib/db";
import { ACTIVE } from "./core.ts";
import {
  fetchFeed,
  NEWS_CATEGORIES,
  NEWS_FEEDS,
  parseFeed,
  urlKey,
  type FetchLike,
  type NewsFeed,
  type NewsItem,
} from "./news-feeds.ts";
import { headlineWords, rejectStory, sameStory } from "./news-filter.ts";
import { newsBody } from "./news-format.ts";
import { NEWS_BIO, NEWS_EMAIL, NEWS_HANDLES, NEWS_NAME, NEWS_USER_ID } from "./official.ts";

/** Stories allowed in any rolling 24 hours, and the UTC-day slot ceiling. */
export const STORIES_PER_DAY = 15;
export const STORY_INTERVAL_MS = 90 * 60_000;
export const CATCH_UP_MAX = 2;
export const MAX_PER_CATEGORY = 3;
export const MAX_PER_SOURCE = 4;
export const ROLLING_WINDOW_MS = 24 * 3600_000;
/** Older stories are yesterday's news. */
export const STORY_MAX_AGE_MS = 48 * 3600_000;
/** How far back a similar headline counts as the same story. */
const SIMILAR_WINDOW_MS = 7 * 24 * 3600_000;
const CLOCK_SKEW_MS = 2 * 3600_000;

/** `CURRENT_EVENTS_ENABLED`: on unless set to false, 0, off or no. */
export function currentEventsEnabled(value: string | undefined): boolean {
  return !/^(?:false|0|off|no)$/i.test(value?.trim() ?? "");
}

export type NewsDeps = {
  fetchImpl?: FetchLike;
  feeds?: readonly NewsFeed[];
  now?: () => Date;
  /** Cap this run. Paced runs already stop at `CATCH_UP_MAX`. */
  limit?: number;
  /**
   * When false, skip the 90-minute gap and the catch-up cap. Tests that need a
   * full mix in one go set this; production traffic and the cron leave it on.
   */
  pace?: boolean;
};

/** How many stories this run may fill, never more than the rolling-day cap. */
export function newsRunLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return STORIES_PER_DAY;
  return Math.max(0, Math.min(STORIES_PER_DAY, Math.floor(limit)));
}

/**
 * How many stories this moment may add. Empty board: one. After that, one per
 * 90 minutes since the latest story, at most two after an idle gap, and never
 * more than 15 in the last 24 hours.
 */
export function storiesDue(now: Date, latestAt: Date | null, rollingCount: number): number {
  if (rollingCount >= STORIES_PER_DAY) return 0;
  const room = STORIES_PER_DAY - rollingCount;
  if (!latestAt) return Math.min(1, room);
  const elapsed = now.getTime() - latestAt.getTime();
  if (elapsed < STORY_INTERVAL_MS) return 0;
  return Math.min(CATCH_UP_MAX, Math.floor(elapsed / STORY_INTERVAL_MS), room);
}

/** Counts only: this is returned over HTTP. */
export type NewsSummary = {
  posted: number;
  /** Stories now on the board for this UTC day, earlier runs included. */
  today: number;
  /** Fresh stories that passed the filters. */
  candidates: number;
  feeds: number;
  feeds_failed: number;
};

type Used = { title: string; category: string; source: string };

/** Create the account on first use. Throws if it was banned, so a ban also stops the import. */
export async function ensureNewsAccount(sql: Sql): Promise<void> {
  const active = () =>
    sql.query(`select 1 as one from profiles pr ${ACTIVE} where pr.user_id = $1`, [NEWS_USER_ID]);
  if ((await active()).length > 0) return;
  await sql`
    insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
    values (${NEWS_USER_ID}, ${NEWS_NAME}, ${NEWS_EMAIL}, true, now(), now())
    on conflict do nothing
  `;
  // A variant is used only if a bot took the handle before it was reserved.
  for (const handle of NEWS_HANDLES) {
    await sql`
      insert into profiles (user_id, handle, name, hue, bio, reply_emails, digest_emails)
      values (${NEWS_USER_ID}, ${handle}, ${NEWS_NAME}, 3, ${NEWS_BIO}, false, false)
      on conflict do nothing
    `;
    if ((await active()).length > 0) return;
  }
  throw new Error("the news account is not available");
}

/** Lists, reviews, explainers and questions make weaker news than something that happened. */
const SOFT =
  /\b(?:best|worst|top|favou?rite)\b.*\b20\d\d\b|\b(?:reviews?|recap|roundup|explained|interview|preview|predictions?|breaking down|guide to|source says|sources say|bracketology|our picks|top picks)\b|^\W?(?:how|why|what|i|my|can|is|are|should|the \d+|\d+)\b|\?\W?$/i;
const NOTABLE =
  /\b(?:discover\w*|found|finds?|scientists|breakthroughs?|records?|first|historic|wins?|won|beats?|victory|title|gold|silver|champions?|unveils?|launch\w*|reveals?|completes?|restores?|lands?|arrives?|milestones?)\b/i;

/** Rank: covered by several outlets, prominent in its feed, recent, and about something that happened. */
export function scoreStories(
  items: readonly NewsItem[],
  now: Date,
  /** Every fresh story, unusable ones included: they still show what is being covered. */
  coverage: readonly NewsItem[] = items,
): Map<NewsItem, number> {
  const others = coverage.map((item) => ({
    source: item.source,
    words: headlineWords(item.title),
  }));
  const seen = new Map<string, number>();
  const scores = new Map<NewsItem, number>();
  for (const item of items) {
    const feed = `${item.source}/${item.category}`;
    const position = seen.get(feed) ?? 0;
    seen.set(feed, position + 1);
    const words = headlineWords(item.title);
    const outlets = new Set(
      others
        .filter((other) => other.source !== item.source && sameStory(words, other.words))
        .map((other) => other.source),
    );
    const age = Math.max(0, now.getTime() - item.publishedAt.getTime()) / STORY_MAX_AGE_MS;
    scores.set(
      item,
      Math.min(outlets.size, 2) * 2 +
        1 / (1 + position / 4) +
        (1 - age) +
        (NOTABLE.test(item.title) ? 0.5 : 0) -
        (SOFT.test(item.title) ? 1.5 : 0) -
        (item.summary ? 0 : 1),
    );
  }
  return scores;
}

/**
 * Up to `slots` stories: one per category before any gets a second, starting
 * with a different category each day so none is always the one left out.
 */
export function pickStories(
  items: readonly NewsItem[],
  used: readonly Used[],
  usedToday: readonly Used[],
  slots: number,
  now: Date,
  coverage: readonly NewsItem[] = items,
): NewsItem[] {
  const scores = scoreStories(items, now, coverage);
  const ranked = [...items].sort((a, b) => scores.get(b)! - scores.get(a)!);
  const taken = used.map((story) => headlineWords(story.title));
  const today: Used[] = [...usedToday];
  const picked: NewsItem[] = [];
  const turn = Math.floor(now.getTime() / 86_400_000) % NEWS_CATEGORIES.length;
  const order = [...NEWS_CATEGORIES.slice(turn), ...NEWS_CATEGORIES.slice(0, turn)];
  const count = (key: "category" | "source", value: string) =>
    today.filter((story) => story[key] === value).length;

  for (let round = 1; round <= MAX_PER_CATEGORY; round += 1) {
    for (const category of order) {
      if (picked.length >= slots) return picked;
      if (count("category", category) >= round) continue;
      const open = ranked.filter(
        (item) =>
          item.category === category &&
          count("source", item.source) < MAX_PER_SOURCE &&
          !taken.some((words) => sameStory(words, headlineWords(item.title))),
      );
      // Prefer an outlet not used yet today.
      const story = open.find((item) => count("source", item.source) === 0) ?? open[0];
      if (!story) continue;
      picked.push(story);
      today.push(story);
      taken.push(headlineWords(story.title));
    }
  }
  return picked;
}

/** Fresh, acceptable stories from every feed that answered. */
export async function gatherStories(
  deps: NewsDeps,
  now: Date,
): Promise<{ items: NewsItem[]; fresh: NewsItem[]; feeds: number; failed: number }> {
  const feeds = deps.feeds ?? NEWS_FEEDS;
  const results = await Promise.allSettled(
    feeds.map(async (feed) => parseFeed(await fetchFeed(feed, deps.fetchImpl), feed)),
  );
  const byUrl = new Map<string, NewsItem>();
  const fresh: NewsItem[] = [];
  let failed = 0;
  results.forEach((result, i) => {
    if (result.status === "rejected" || result.value.length === 0) {
      failed += 1;
      const reason = result.status === "rejected" ? result.reason : "no entries";
      console.error(
        `[news] ${feeds[i]!.url} failed:`,
        reason instanceof Error ? reason.message : reason,
      );
      return;
    }
    for (const item of result.value) {
      const age = now.getTime() - item.publishedAt.getTime();
      if (age > STORY_MAX_AGE_MS || age < -CLOCK_SKEW_MS) continue;
      fresh.push(item);
      // In two feeds of one outlet, the more specific category (listed later) wins.
      if (!rejectStory(item)) byUrl.set(urlKey(item.url), item);
    }
  });
  return { items: [...byUrl.values()], fresh, feeds: feeds.length, failed };
}

export async function importNews(sql: Sql, deps: NewsDeps = {}): Promise<NewsSummary> {
  const now = (deps.now ?? (() => new Date()))();
  const day = now.toISOString().slice(0, 10);
  const pace = deps.pace !== false;
  const usedToday = await sql<Used & { slot: number }>`
    select title, category, source, slot from news_stories where day = ${day}::date
  `;
  const windowStart = new Date(now.getTime() - ROLLING_WINDOW_MS).toISOString();
  const rolling = await sql<Used & { created_at: string }>`
    select title, category, source, created_at::text as created_at from news_stories
    where created_at > ${windowStart}::timestamptz
  `;
  const [latest] = await sql<{ created_at: string | Date }>`
    select created_at from news_stories order by created_at desc limit 1
  `;
  const due = pace
    ? storiesDue(
        now,
        latest
          ? latest.created_at instanceof Date
            ? latest.created_at
            : new Date(latest.created_at)
          : null,
        rolling.length,
      )
    : newsRunLimit(undefined);
  const cap = Math.min(due, newsRunLimit(deps.limit), STORIES_PER_DAY - rolling.length);
  const summary: NewsSummary = {
    posted: 0,
    today: usedToday.length,
    candidates: 0,
    feeds: 0,
    feeds_failed: 0,
  };
  if (cap <= 0) return summary;
  await ensureNewsAccount(sql);

  const gathered = await gatherStories(deps, now);
  summary.feeds = gathered.feeds;
  summary.feeds_failed = gathered.failed;
  if (gathered.failed === gathered.feeds) throw new Error("no news feed could be read");

  const keys = gathered.items.map((item) => urlKey(item.url));
  const known = await sql.query<{ url_key: string }>(
    "select url_key from news_stories where url_key = any($1::text[])",
    [keys],
  );
  const knownKeys = new Set(known.map((row) => row.url_key));
  const items = gathered.items.filter((item) => !knownKeys.has(urlKey(item.url)));
  summary.candidates = items.length;

  const recent = await sql<Used>`
    select title, category, source from news_stories
    where created_at > ${new Date(now.getTime() - SIMILAR_WINDOW_MS).toISOString()}::timestamptz
  `;
  const free = Array.from({ length: STORIES_PER_DAY }, (_, i) => i + 1).filter(
    (slot) => !usedToday.some((story) => Number(story.slot) === slot),
  );
  const stories = pickStories(
    items,
    recent,
    rolling,
    Math.min(cap, free.length),
    now,
    gathered.fresh,
  );

  for (const [i, story] of stories.entries()) {
    const at = new Date(now.getTime() - i * 1000).toISOString();
    // One statement, so a story and its post appear together or not at all. A
    // run at the same time that got the slot or the URL first makes this a no-op.
    const rows = await sql.query(
      `with story as (
         insert into news_stories (url_key, post_id, day, slot, category, source, title, url, created_at)
         values ($1, $2, $3::date, $4, $5, $6, $7, $8, $9::timestamptz)
         on conflict do nothing
         returning post_id
       )
       insert into posts (id, user_id, body, board, title, created_at)
       select post_id, $10, $11, 'current-events', $7, $9::timestamptz from story
       returning id`,
      [
        urlKey(story.url),
        crypto.randomUUID(),
        day,
        free[i],
        story.category,
        story.source,
        story.title,
        story.url,
        at,
        NEWS_USER_ID,
        newsBody(story),
      ],
    );
    summary.posted += rows.length;
  }
  summary.today += summary.posted;
  return summary;
}
