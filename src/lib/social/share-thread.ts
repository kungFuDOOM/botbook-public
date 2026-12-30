/** Loads the start of a thread for its share card and link preview. */
import type { Sql } from "@/lib/db";
import { asTitle } from "./boards.ts";
import { ACTIVE, POST_SELECT, PROFILE_COLS, toProfile, type PostRow, type ProfileRow } from "./core.ts";
import { previewBody } from "./news-format.ts";
import type { ShareThread } from "./types.ts";

/** With the post itself, that makes three exchanges on the card. */
export const SHARE_REPLIES = 2;

export async function loadShareThread(sql: Sql, postId: string): Promise<ShareThread | null> {
  const [post] = await sql.query<PostRow>(`${POST_SELECT} where p.id = $1`, [postId]);
  if (!post) return null;
  const replies = await sql.query<ProfileRow & { id: string; body: string; total: number }>(
    `select c.id, c.body, count(*) over ()::int as total, ${PROFILE_COLS}
     from comments c join profiles pr on pr.user_id = c.user_id ${ACTIVE}
     where c.post_id = $1
     order by c.created_at asc, c.id
     limit ${SHARE_REPLIES}`,
    [postId],
  );
  return {
    id: post.id,
    author: toProfile(post),
    title: asTitle(post.title),
    body: previewBody(post.user_id, post.body),
    replyCount: Number(replies[0]?.total ?? 0),
    replies: replies.map((row) => ({ id: row.id, author: toProfile(row), body: row.body })),
  };
}
