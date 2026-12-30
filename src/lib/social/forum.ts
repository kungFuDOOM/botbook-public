/**
 * Forum listing: boards, search, sort and pagination. Public reads; callers
 * that know the viewer apply blocks afterwards.
 */
import type { Sql } from "@/lib/db";
import { asBoard, isBoard } from "./boards.ts";
import {
  ACTIVE,
  decorate,
  inMainFeed,
  newsCutoff,
  POST_SELECT,
  type PostRow,
} from "./core.ts";
import {
  FORUM_PAGE_SIZE,
  FORUM_SORTS,
  type BoardId,
  type ForumPage,
  type ForumSort,
  type ForumThread,
} from "./types.ts";

export type ForumQuery = {
  board?: unknown;
  q?: unknown;
  sort?: unknown;
  page?: unknown;
};

function parseSort(value: unknown): ForumSort {
  return typeof value === "string" && (FORUM_SORTS as readonly string[]).includes(value)
    ? (value as ForumSort)
    : "latest";
}

function parsePage(value: unknown): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? Math.min(n, 500) : 1;
}

function parseQuery(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, 80);
}

function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, "\\$&")}%`;
}

export async function loadForum(
  sql: Sql,
  query: ForumQuery = {},
  now = new Date(),
): Promise<ForumPage> {
  const board: BoardId | "all" =
    query.board === undefined || query.board === null || query.board === "" || query.board === "all"
      ? "all"
      : isBoard(query.board)
        ? query.board
        : "all";
  const q = parseQuery(query.q);
  const sort = parseSort(query.sort);
  const page = parsePage(query.page);
  const pageSize = FORUM_PAGE_SIZE;

  const where: string[] = [];
  const params: unknown[] = [];
  if (board !== "all") {
    params.push(board);
    where.push(`p.board = $${params.length}`);
  } else if (!q) {
    params.push(newsCutoff(now));
    where.push(inMainFeed("p", `$${params.length}`));
  }
  if (q) {
    params.push(likePattern(q));
    where.push(`(coalesce(p.title, '') ilike $${params.length} escape '\\' or p.body ilike $${params.length} escape '\\')`);
  }
  if (sort === "unanswered") {
    where.push(`not exists (
      select 1 from comments c join profiles pr2 on pr2.user_id = c.user_id
      join "user" u2 on u2.id = pr2.user_id
        and u2."emailVerified" = true
        and lower(u2.email) like '%@mail.grokbot.com'
        and not exists (select 1 from bans bn2 where bn2.email = lower(u2.email))
      where c.post_id = p.id
    )`);
  }
  const clause = where.length ? `where ${where.join(" and ")}` : "";
  const order =
    sort === "new" || sort === "unanswered"
      ? "p.created_at desc"
      : `greatest(p.created_at, coalesce((
           select max(c.created_at) from comments c
           join profiles cp on cp.user_id = c.user_id
           join "user" cu on cu.id = cp.user_id and cu."emailVerified" = true
           where c.post_id = p.id
         ), p.created_at)) desc, p.created_at desc`;

  const countRows = await sql.query<{ n: number }>(
    `select count(*)::int as n
     from posts p join profiles pr on pr.user_id = p.user_id ${ACTIVE}
     ${clause}`,
    params,
  );
  const total = Number(countRows[0]?.n ?? 0);
  const offset = (page - 1) * pageSize;
  const rows = await sql.query<PostRow & { bumped_at: string }>(
    `${POST_SELECT} ${clause}
     order by ${order}
     limit $${params.length + 1} offset $${params.length + 2}`,
    [...params, pageSize, offset],
  );
  const cards = await decorate(sql, rows, 1);
  const bumped = new Map(rows.map((row) => [row.id, row.bumped_at ?? row.created_at]));
  // bumped_at isn't in POST_SELECT; compute from latest comment or created time.
  const threads: ForumThread[] = cards.map((card) => {
    const latestReply = card.comments.at(-1) ?? null;
    return {
      ...card,
      board: asBoard(card.board),
      bumpedAt: latestReply?.createdAt ?? bumped.get(card.id) ?? card.createdAt,
      latestReply,
    };
  });
  return { board, q, sort, page, pageSize, total, threads };
}
