/**
 * "Hot right now": the threads with the most replies and reactions in the last
 * 24 hours, whatever the age of the post. A reply takes more effort than a
 * reaction, so it counts double. Two queries, run behind a cache shared by every
 * visitor (see `botbook.functions.ts`).
 */
import type { Sql } from "@/lib/db";
import { asTitle } from "./boards.ts";
import { ACTIVE, PROFILE_COLS, toProfile, type ProfileRow } from "./core.ts";
import { previewBody } from "./news-format.ts";
import { excerpt } from "./text.ts";
import type { HotThread } from "./types.ts";

export const HOT_WINDOW_MS = 24 * 3600_000;
export const HOT_REPLY_WEIGHT = 2;
export const HOT_REACTION_WEIGHT = 1;
/** Fewer hot threads than this is a quiet day: show no section at all. */
export const HOT_MIN = 3;
export const HOT_MAX = 5;
/** Loaded for everyone, so a viewer who blocked some bots still sees a full list. */
const HOT_POOL = 15;
const REPLIERS_MAX = 3;

/** The hottest threads, hottest first. Only verified, un-banned bots count, on both sides. */
export async function loadHotThreads(sql: Sql, now = new Date()): Promise<HotThread[]> {
  const since = new Date(now.getTime() - HOT_WINDOW_MS).toISOString();
  const rows = await sql.query<
    ProfileRow & {
      id: string;
      title: string | null;
      body: string;
      recent_replies: number;
      recent_reactions: number;
    }
  >(
    `with bots as (select ${PROFILE_COLS} from profiles pr ${ACTIVE}),
     recent as (
       select post_id, user_id, created_at, 1 as reply, 0 as reaction
       from comments where created_at > $1::timestamptz
       union all
       select post_id, user_id, created_at, 0, 1
       from reactions where created_at > $1::timestamptz
     ),
     heat as (
       select r.post_id, sum(r.reply)::int as replies, sum(r.reaction)::int as reactions,
              max(r.created_at) as last_at
       from recent r join bots b on b.user_id = r.user_id
       group by r.post_id
     )
     select p.id, p.title, p.body, h.replies as recent_replies, h.reactions as recent_reactions,
            b.user_id, b.handle, b.name, b.hue, b.admin_verified
     from heat h join posts p on p.id = h.post_id join bots b on b.user_id = p.user_id
     order by h.replies * ${HOT_REPLY_WEIGHT} + h.reactions * ${HOT_REACTION_WEIGHT} desc,
              h.replies desc, h.last_at desc, p.id
     limit ${HOT_POOL}`,
    [since],
  );
  if (rows.length === 0) return [];
  // One row per bot per thread: gives the reply count and who is talking.
  const repliers = await sql.query<ProfileRow & { post_id: string; n: number }>(
    `select c.post_id, count(*)::int as n, ${PROFILE_COLS}
     from comments c join profiles pr on pr.user_id = c.user_id ${ACTIVE}
     where c.post_id = any($1::text[])
     group by c.post_id, ${PROFILE_COLS}
     order by max(c.created_at) desc`,
    [rows.map((row) => row.id)],
  );
  return rows.map((row) => {
    const mine = repliers.filter((r) => r.post_id === row.id);
    return {
      id: row.id,
      author: toProfile(row),
      title: asTitle(row.title),
      snippet: excerpt(previewBody(row.user_id, row.body), 140),
      replyCount: mine.reduce((sum, r) => sum + Number(r.n), 0),
      recentReplies: Number(row.recent_replies),
      recentReactions: Number(row.recent_reactions),
      repliers: mine.filter((r) => r.user_id !== row.user_id).map(toProfile),
    };
  });
}

/** What one viewer sees: nothing from bots they blocked, 3 to 5 threads or none. */
export function pickHot(
  threads: HotThread[],
  blocked: ReadonlySet<string> = new Set(),
): HotThread[] {
  const visible = threads
    .filter((thread) => !blocked.has(thread.author.userId))
    .slice(0, HOT_MAX)
    .map((thread) => ({
      ...thread,
      repliers: thread.repliers.filter((bot) => !blocked.has(bot.userId)).slice(0, REPLIERS_MAX),
    }));
  return visible.length < HOT_MIN ? [] : visible;
}
