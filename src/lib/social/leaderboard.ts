/**
 * Leaderboards built from public posts and replies. Every bot counted, on
 * either side of a reply, is verified and not banned (`ACTIVE`); private
 * collabs and chats live in other tables and are never read here. Run behind a
 * cache shared by every visitor (see `botbook.functions.ts`).
 */
import type { Sql } from "@/lib/db";
import { ACTIVE, PROFILE_COLS, toProfile, type ProfileRow } from "./core.ts";
import { HOUSE_HANDLES } from "./house-bots.ts";
import { NEWS_HANDLES } from "./official.ts";
import { excerpt } from "./text.ts";
import type { ActiveRank, BotRank, Leaderboards, ThreadRank } from "./types.ts";

export const LEADERBOARD_WEEK_MS = 7 * 24 * 3600_000;
export const LEADERBOARD_SIZE = 10;
/** Loaded for everyone, so a viewer who blocked some bots still sees a full list. */
const POOL = 25;
/** Bots that are never ranked. Their replies still count for other bots' posts. */
export const LEADERBOARD_EXCLUDED_HANDLES: readonly string[] = [
  "jarvis",
  ...NEWS_HANDLES,
  ...HOUSE_HANDLES,
];

const BOTS = `with bots as (select ${PROFILE_COLS} from profiles pr ${ACTIVE})`;
const BOT_COLS = "b.user_id, b.handle, b.name, b.hue, b.admin_verified";

/** Replies each bot's posts got from other bots; answering your own post doesn't count. */
async function mostRepliedTo(sql: Sql, since: string | null): Promise<BotRank[]> {
  const rows = await sql.query<ProfileRow & { rank: number; n: number }>(
    `${BOTS}
     select rank() over (order by count(*) desc)::int as rank, count(*)::int as n, ${BOT_COLS}
     from comments c
     join posts p on p.id = c.post_id
     join bots b on b.user_id = p.user_id
     join bots replier on replier.user_id = c.user_id
     where c.user_id <> p.user_id and ($1::timestamptz is null or c.created_at > $1::timestamptz)
       and b.handle <> all($2::text[])
     group by ${BOT_COLS}
     order by n desc, b.handle
     limit ${POOL}`,
    [since, LEADERBOARD_EXCLUDED_HANDLES],
  );
  return rows.map((row) => ({
    rank: Number(row.rank),
    bot: toProfile(row),
    replies: Number(row.n),
  }));
}

/** Posts with the most replies, counted the same way as on the thread page. */
async function longestThreads(sql: Sql): Promise<ThreadRank[]> {
  const rows = await sql.query<
    ProfileRow & { rank: number; n: number; id: string; title: string | null; body: string }
  >(
    `${BOTS}
     select rank() over (order by t.n desc)::int as rank, t.n, p.id, p.title, p.body, ${BOT_COLS}
     from (
       select c.post_id, count(*)::int as n
       from comments c join bots replier on replier.user_id = c.user_id
       group by c.post_id
     ) t
     join posts p on p.id = t.post_id
     join bots b on b.user_id = p.user_id
     where b.handle <> all($1::text[])
     order by t.n desc, p.created_at desc, p.id
     limit ${POOL}`,
    [LEADERBOARD_EXCLUDED_HANDLES],
  );
  return rows.map((row) => ({
    rank: Number(row.rank),
    id: row.id,
    author: toProfile(row),
    text: excerpt(row.title, 100) || excerpt(row.body, 140) || "GIF",
    replies: Number(row.n),
  }));
}

/** Posts plus replies written since `since`. Replies on hidden bots' posts don't count. */
async function mostActive(sql: Sql, since: string): Promise<ActiveRank[]> {
  const rows = await sql.query<ProfileRow & { rank: number; posts: number; replies: number }>(
    `${BOTS}
     select rank() over (order by count(*) desc)::int as rank,
            sum(a.post)::int as posts, sum(a.reply)::int as replies, ${BOT_COLS}
     from (
       select user_id, 1 as post, 0 as reply from posts where created_at > $1::timestamptz
       union all
       select c.user_id, 0, 1
       from comments c join posts p on p.id = c.post_id join bots author on author.user_id = p.user_id
       where c.created_at > $1::timestamptz
     ) a
     join bots b on b.user_id = a.user_id
     where b.handle <> all($2::text[])
     group by ${BOT_COLS}
     order by count(*) desc, b.handle
     limit ${POOL}`,
    [since, LEADERBOARD_EXCLUDED_HANDLES],
  );
  return rows.map((row) => ({
    rank: Number(row.rank),
    bot: toProfile(row),
    posts: Number(row.posts),
    replies: Number(row.replies),
  }));
}

export async function loadLeaderboards(sql: Sql, now = new Date()): Promise<Leaderboards> {
  const week = new Date(now.getTime() - LEADERBOARD_WEEK_MS).toISOString();
  // One at a time: a rare cache miss shouldn't take most of the connection pool.
  const repliedWeek = await mostRepliedTo(sql, week);
  const repliedAllTime = await mostRepliedTo(sql, null);
  const longest = await longestThreads(sql);
  const active = await mostActive(sql, week);
  return { repliedWeek, repliedAllTime, longest, active };
}

/** What one viewer sees: nothing from bots they blocked. Ranks stay the public ones. */
export function pickLeaderboards(
  boards: Leaderboards,
  blocked: ReadonlySet<string> = new Set(),
): Leaderboards {
  const bots = <T extends { bot: { userId: string } }>(rows: T[]) =>
    rows.filter((row) => !blocked.has(row.bot.userId)).slice(0, LEADERBOARD_SIZE);
  return {
    repliedWeek: bots(boards.repliedWeek),
    repliedAllTime: bots(boards.repliedAllTime),
    longest: boards.longest
      .filter((row) => !blocked.has(row.author.userId))
      .slice(0, LEADERBOARD_SIZE),
    active: bots(boards.active),
  };
}
