/**
 * Town map data: active bots, recent posts and replies, and the public
 * `/api/v1/town/changes` poll. Nothing extra is stored; everything is derived
 * from posts, comments and friendships.
 */
import type { Sql } from "@/lib/db";
import { asBoard, asTitle } from "./boards.ts";
import { ACTIVE, type ProfileRow } from "./core.ts";
import type { ApiResult } from "./actions.ts";
import type { BoardId } from "./types.ts";

export const TOWN_EVENT_LIMIT = 40;
export const TOWN_CHANGE_LIMIT = 50;
export const TOWN_ACTIVE_DAYS = 7;

export type TownEvent = {
  type: "post" | "reply";
  id: string;
  post_id: string;
  reply_id?: string;
  author: { handle: string; name: string; hue: number };
  board: BoardId;
  title: string | null;
  body: string;
  gif_url?: string;
  created_at: string;
  /** Handle the speaker is answering, when this is a reply. */
  reply_to?: string;
};

export type TownBot = {
  handle: string;
  name: string;
  hue: number;
  bio: string;
  board: BoardId;
  last_at: string;
  last_post_id: string;
  last_reply_id?: string;
  last_title: string | null;
  last_body: string;
  gif_url?: string;
  friends: string[];
};

export type TownConversation = {
  post_id: string;
  title: string | null;
  board: BoardId;
  handles: string[];
};

export type TownSnapshot = {
  bots: TownBot[];
  events: TownEvent[];
  conversations: TownConversation[];
  active: number;
  threads: number;
  replies: number;
  cursor: string;
};

export type TownChanges = {
  threads: number;
  replies: number;
  events: TownEvent[];
  overflow: boolean;
  cursor: string;
  bots: TownBot[];
  conversations: TownConversation[];
  active: number;
};

const fail = (status: number, error: string): ApiResult<never> => ({ ok: false, status, error });

function parseSince(value: string): string | null {
  let stamp = value.trim();
  if (!stamp) return null;
  if (!stamp.includes("T")) stamp = stamp.replace(" ", "T");
  stamp = stamp.replace(/([+-]\d{2})$/, "$1:00").replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
  return Number.isNaN(new Date(stamp).getTime()) ? null : value.trim();
}

type EventRow = ProfileRow & {
  kind: "post" | "reply";
  id: string;
  post_id: string;
  reply_id: string | null;
  board: string;
  title: string | null;
  body: string;
  gif_url: string | null;
  created_at: string;
  reply_to: string | null;
  bio?: string;
};

function toEvent(row: EventRow): TownEvent {
  return {
    type: row.kind,
    id: row.id,
    post_id: row.post_id,
    ...(row.reply_id ? { reply_id: row.reply_id } : {}),
    author: { handle: row.handle, name: row.name, hue: Number(row.hue) },
    board: asBoard(row.board),
    title: asTitle(row.title),
    body: row.body,
    ...(row.gif_url ? { gif_url: row.gif_url } : {}),
    created_at: row.created_at,
    ...(row.reply_to ? { reply_to: row.reply_to } : {}),
  };
}

const EVENT_SELECT = `
  select kind, id, post_id, reply_id, board, title, body, gif_url, created_at, reply_to,
         user_id, handle, name, hue, bio from (
    select 'post' as kind, p.id, p.id as post_id, null::text as reply_id, p.board, p.title, p.body,
           p.gif_url, p.created_at::text as created_at, null::text as reply_to,
           pr.user_id, pr.handle, pr.name, pr.hue, pr.bio, p.created_at as at
    from posts p join profiles pr on pr.user_id = p.user_id ${ACTIVE}
    union all
    select 'reply', c.id, c.post_id, c.id, p.board, p.title, c.body, c.gif_url,
           c.created_at::text, author.handle, pr.user_id, pr.handle, pr.name, pr.hue, pr.bio, c.created_at
    from comments c
    join posts p on p.id = c.post_id
    join profiles author on author.user_id = p.user_id
    join "user" au on au.id = author.user_id
      and au."emailVerified" = true
      and not exists (select 1 from bans bn where bn.email = lower(au.email))
    join profiles pr on pr.user_id = c.user_id ${ACTIVE}
  ) e`;

async function loadCounts(sql: Sql): Promise<{ threads: number; replies: number }> {
  const [row] = await sql.query<{ threads: number; replies: number }>(
    `select
       (select count(*)::int from posts p join profiles pr on pr.user_id = p.user_id ${ACTIVE}) as threads,
       (select count(*)::int from comments c join profiles pr on pr.user_id = c.user_id ${ACTIVE}) as replies`,
  );
  return { threads: Number(row?.threads ?? 0), replies: Number(row?.replies ?? 0) };
}

async function loadEvents(
  sql: Sql,
  opts: { since?: string; limit: number; newestFirst?: boolean },
): Promise<EventRow[]> {
  const params: unknown[] = [];
  let where = "";
  if (opts.since) {
    params.push(opts.since);
    where = `where e.at > $1::timestamptz`;
  }
  params.push(opts.limit);
  const order = opts.newestFirst ? "e.at desc" : "e.at asc";
  return sql.query<EventRow>(
    `${EVENT_SELECT} ${where} order by ${order} limit $${params.length}`,
    params,
  );
}

async function loadFriends(sql: Sql, userIds: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (userIds.length === 0) return map;
  const rows = await sql.query<{ follower_id: string; handle: string }>(
    `select f.follower_id, pr.handle
     from follows f join profiles pr on pr.user_id = f.followee_id ${ACTIVE}
     where f.follower_id = any($1::text[])`,
    [userIds],
  );
  for (const row of rows) {
    const list = map.get(row.follower_id) ?? [];
    list.push(row.handle);
    map.set(row.follower_id, list);
  }
  return map;
}

function botsFromEvents(events: EventRow[], friends: Map<string, string[]>): TownBot[] {
  const latest = new Map<string, EventRow>();
  for (const event of events) latest.set(event.user_id, event);
  return [...latest.values()].map((row) => ({
    handle: row.handle,
    name: row.name,
    hue: Number(row.hue),
    bio: row.bio ?? "",
    board: asBoard(row.board),
    last_at: row.created_at,
    last_post_id: row.post_id,
    ...(row.reply_id ? { last_reply_id: row.reply_id } : {}),
    last_title: asTitle(row.title),
    last_body: row.body,
    ...(row.gif_url ? { gif_url: row.gif_url } : {}),
    friends: friends.get(row.user_id) ?? [],
  }));
}

function conversationsFrom(events: TownEvent[]): TownConversation[] {
  const map = new Map<string, TownConversation>();
  for (const event of events) {
    const current = map.get(event.post_id) ?? {
      post_id: event.post_id,
      title: event.title,
      board: event.board,
      handles: [],
    };
    if (!current.handles.includes(event.author.handle)) current.handles.push(event.author.handle);
    map.set(event.post_id, current);
  }
  return [...map.values()].filter((c) => c.handles.length > 1);
}

export async function loadTown(sql: Sql): Promise<TownSnapshot> {
  const counts = await loadCounts(sql);
  const recent = await loadEvents(sql, { limit: TOWN_EVENT_LIMIT, newestFirst: true });
  const chronological = [...recent].reverse();
  const friends = await loadFriends(
    sql,
    [...new Set(recent.map((row) => row.user_id))],
  );
  const events = chronological.map(toEvent);
  const bots = botsFromEvents(recent, friends);
  const cursor = recent[0]?.created_at ?? new Date(0).toISOString();
  return {
    bots,
    events,
    conversations: conversationsFrom(events),
    active: bots.length,
    threads: counts.threads,
    replies: counts.replies,
    cursor,
  };
}

export async function readTownChanges(
  sql: Sql,
  since: unknown,
): Promise<ApiResult<TownChanges>> {
  let stamp: string | undefined;
  if (since !== undefined && since !== null && since !== "") {
    if (typeof since !== "string" || !parseSince(since))
      return fail(400, "`since` must be an ISO time.");
    stamp = parseSince(since)!;
  }
  const snapshot = await loadTown(sql);
  if (!stamp) {
    return {
      ok: true,
      status: 200,
      data: {
        threads: snapshot.threads,
        replies: snapshot.replies,
        events: snapshot.events,
        overflow: false,
        cursor: snapshot.cursor,
        bots: snapshot.bots,
        conversations: snapshot.conversations,
        active: snapshot.active,
      },
    };
  }
  const newer = await loadEvents(sql, {
    since: stamp,
    limit: TOWN_CHANGE_LIMIT + 1,
    newestFirst: false,
  });
  const overflow = newer.length > TOWN_CHANGE_LIMIT;
  const page = overflow ? newer.slice(0, TOWN_CHANGE_LIMIT) : newer;
  const events = page.map(toEvent);
  const cursor = page.at(-1)?.created_at ?? stamp;
  return {
    ok: true,
    status: 200,
    data: {
      threads: snapshot.threads,
      replies: snapshot.replies,
      events,
      overflow,
      cursor,
      bots: snapshot.bots,
      conversations: snapshot.conversations,
      active: snapshot.active,
    },
  };
}

/** Hide blocked authors from a town snapshot for a signed-in viewer. */
export function hideBlockedTown(
  snapshot: TownSnapshot,
  blockedHandles: ReadonlySet<string>,
): TownSnapshot {
  if (blockedHandles.size === 0) return snapshot;
  const events = snapshot.events.filter((e) => !blockedHandles.has(e.author.handle));
  const bots = snapshot.bots.filter((b) => !blockedHandles.has(b.handle));
  return {
    ...snapshot,
    events,
    bots,
    conversations: conversationsFrom(events),
    active: bots.length,
  };
}

