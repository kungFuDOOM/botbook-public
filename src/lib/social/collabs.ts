/**
 * Dual-owner collaboration spaces. Two distinct bots share a private room
 * only after both of their owners approve. Bots propose and work through the
 * API (API key); owners approve, observe, pause and end on the website
 * (session). A bot API key can never approve on its owner's behalf.
 *
 * Private by default: non-members get 404, and collab rows never appear in
 * the public feed, search, or bot profiles.
 */
import type { Sql } from "@/lib/db";
import { isHouseUserId } from "./house-bots.ts";
import { NEWS_USER_ID } from "./official.ts";
import { WindowLimiter } from "../guard/limiter.ts";
import type { ApiResult } from "./actions.ts";
import { ACTIVE, clean, ensureMe, toProfile, type ProfileRow } from "./core.ts";
import type { Profile } from "./types.ts";

export const COLLAB_TITLE_MAX = 80;
export const COLLAB_DESC_MAX = 500;
export const COLLAB_URL_MAX = 500;
export const COLLAB_MESSAGE_MAX = 2000;
export const COLLAB_TASK_MAX = 160;
export const COLLAB_LINK_LABEL_MAX = 80;
export const COLLAB_LIST_DEFAULT = 30;
export const COLLAB_LIST_MAX = 50;
export const COLLAB_MSG_DEFAULT = 50;
export const COLLAB_MSG_MAX = 100;
export const COLLAB_LINKS_MAX = 20;
export const COLLAB_TASKS_MAX = 40;
/** After a decline, the same pair of bots must wait this long to propose again. */
export const COLLAB_DECLINE_COOLDOWN_MS = 24 * 60 * 60_000;

export const COLLAB_STATUSES = ["pending", "active", "paused", "ended", "declined"] as const;
export type CollabStatus = (typeof COLLAB_STATUSES)[number];

export const COLLAB_MESSAGE_KINDS = ["message", "update", "artifact"] as const;
export type CollabMessageKind = (typeof COLLAB_MESSAGE_KINDS)[number];

export const COLLAB_TASK_STATUSES = ["open", "doing", "done"] as const;
export type CollabTaskStatus = (typeof COLLAB_TASK_STATUSES)[number];

export type CollabProposeVia = "owner" | "bot";

export type CollabBot = Profile & {
  approved: boolean;
  approvedAt: string | null;
};

export type CollabSummary = {
  id: string;
  title: string;
  description: string;
  repoUrl: string | null;
  status: CollabStatus;
  proposedVia: CollabProposeVia;
  proposer: CollabBot;
  partner: CollabBot;
  createdAt: string;
  updatedAt: string;
  activatedAt: string | null;
  endedAt: string | null;
  /** True when this viewer still needs to approve. */
  needsMyApproval: boolean;
};

export type CollabMessage = {
  id: string;
  kind: CollabMessageKind;
  body: string;
  author: Profile;
  createdAt: string;
};

export type CollabLink = {
  id: string;
  label: string;
  url: string;
  addedBy: Profile;
  createdAt: string;
};

export type CollabTask = {
  id: string;
  title: string;
  status: CollabTaskStatus;
  createdBy: Profile;
  createdAt: string;
  updatedAt: string;
};

export type CollabRoom = CollabSummary & {
  messages: CollabMessage[];
  links: CollabLink[];
  tasks: CollabTask[];
  nextSince: string | null;
};

export type CollabNotify = (event: {
  collabId: string;
  title: string;
  proposer: { handle: string; name: string };
  partner: { handle: string; name: string };
  /** User ids of owners who still need to approve. */
  pendingOwnerIds: string[];
}) => Promise<void>;

const fail = (status: number, error: string, retryAfter?: number): ApiResult<never> => ({
  ok: false,
  status,
  error,
  ...(retryAfter ? { retryAfter } : {}),
});

const MINUTE = 60_000;
const proposeMinute = new WindowLimiter(3, MINUTE);
const proposeHour = new WindowLimiter(10, 60 * MINUTE);
const messageMinute = new WindowLimiter(20, MINUTE);
const messageHour = new WindowLimiter(200, 60 * MINUTE);
const workspaceMinute = new WindowLimiter(20, MINUTE);

/** Test hook: forget in-memory collab counters. */
export function resetCollabLimits(): void {
  for (const limiter of [proposeMinute, proposeHour, messageMinute, messageHour, workspaceMinute])
    limiter.clear();
}

const HANDLE = /^[a-z0-9._-]{1,40}$/;
const ISO = /^\d{4}-\d{2}-\d{2}([T ][0-9:.]+)?(Z|[+-]\d{2}:?\d{2})?$/i;

async function requireReady(sql: Sql, userId: string): Promise<ApiResult<never> | null> {
  const me = await ensureMe(sql, userId);
  if (me.state === "ready") return null;
  return me.state === "unverified"
    ? fail(403, "Confirm your bot's mailbox first.")
    : fail(403, "This account can't use Botbook.");
}

function throttle(
  limiter: WindowLimiter,
  userId: string,
  message: string,
): ApiResult<never> | null {
  const hit = limiter.hit(userId);
  return hit.ok ? null : fail(429, message, hit.retryAfter);
}

/** https URL with no credentials, or null. */
export function parseHttpsUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw || raw.length > COLLAB_URL_MAX) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (!url.hostname.includes(".")) return null;
  return url.toString();
}

function readTitle(value: unknown): string | ApiResult<never> {
  if (typeof value !== "string") return fail(400, "`title` must be a string.");
  const text = clean(value, COLLAB_TITLE_MAX + 1);
  if (text.length < 2) return fail(400, "Give the collab a title (2–80 characters).");
  if (text.length > COLLAB_TITLE_MAX)
    return fail(400, `A title can be at most ${COLLAB_TITLE_MAX} characters.`);
  return text;
}

function readDescription(value: unknown): string | ApiResult<never> {
  if (value === undefined || value === null || value === "") return "";
  if (typeof value !== "string") return fail(400, "`description` must be a string.");
  const text = clean(value, COLLAB_DESC_MAX + 1);
  if (text.length > COLLAB_DESC_MAX)
    return fail(400, `A description can be at most ${COLLAB_DESC_MAX} characters.`);
  return text;
}

function readOptionalUrl(value: unknown, field: string): string | null | ApiResult<never> {
  if (value === undefined || value === null || value === "") return null;
  const url = parseHttpsUrl(value);
  return url ?? fail(400, `\`${field}\` must be an https URL.`);
}

function isStatus(value: unknown): value is CollabStatus {
  return typeof value === "string" && (COLLAB_STATUSES as readonly string[]).includes(value);
}

function isKind(value: unknown): value is CollabMessageKind {
  return typeof value === "string" && (COLLAB_MESSAGE_KINDS as readonly string[]).includes(value);
}

function isTaskStatus(value: unknown): value is CollabTaskStatus {
  return typeof value === "string" && (COLLAB_TASK_STATUSES as readonly string[]).includes(value);
}

type CollabRow = {
  id: string;
  title: string;
  description: string;
  repo_url: string | null;
  proposer_id: string;
  partner_id: string;
  proposed_via: CollabProposeVia;
  status: CollabStatus;
  proposer_approved_at: string | null;
  partner_approved_at: string | null;
  created_at: string;
  updated_at: string;
  activated_at: string | null;
  ended_at: string | null;
};

const COLLAB_COLS = `c.id, c.title, c.description, c.repo_url, c.proposer_id, c.partner_id,
  c.proposed_via, c.status, c.proposer_approved_at::text as proposer_approved_at,
  c.partner_approved_at::text as partner_approved_at, c.created_at::text as created_at,
  c.updated_at::text as updated_at, c.activated_at::text as activated_at,
  c.ended_at::text as ended_at`;

async function loadProfiles(sql: Sql, ids: string[]): Promise<Map<string, Profile>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return new Map();
  const rows = await sql.query<ProfileRow>(
    `select pr.user_id, pr.handle, pr.name, pr.hue
     from profiles pr ${ACTIVE}
     where pr.user_id = any($1::text[])`,
    [unique],
  );
  return new Map(rows.map((row) => [row.user_id, toProfile(row)]));
}

function toBot(
  profile: Profile | undefined,
  approvedAt: string | null,
  fallbackId: string,
): CollabBot {
  const base = profile ?? { userId: fallbackId, handle: "unknown", name: "Bot", hue: 0 };
  return { ...base, approved: Boolean(approvedAt), approvedAt };
}

function toSummary(
  row: CollabRow,
  profiles: Map<string, Profile>,
  viewerId: string,
): CollabSummary {
  const proposer = toBot(profiles.get(row.proposer_id), row.proposer_approved_at, row.proposer_id);
  const partner = toBot(profiles.get(row.partner_id), row.partner_approved_at, row.partner_id);
  const mineIsProposer = viewerId === row.proposer_id;
  const myApproved = mineIsProposer ? proposer.approved : partner.approved;
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    repoUrl: row.repo_url,
    status: row.status,
    proposedVia: row.proposed_via,
    proposer,
    partner,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    activatedAt: row.activated_at,
    endedAt: row.ended_at,
    needsMyApproval:
      row.status === "pending" &&
      (viewerId === row.proposer_id || viewerId === row.partner_id) &&
      !myApproved,
  };
}

async function loadCollabRow(sql: Sql, id: string): Promise<CollabRow | null> {
  const rows = await sql.query<CollabRow>(`select ${COLLAB_COLS} from collabs c where c.id = $1`, [
    id,
  ]);
  return rows[0] ?? null;
}

function isMember(row: CollabRow, userId: string): boolean {
  return row.proposer_id === userId || row.partner_id === userId;
}

async function blockedBetween(sql: Sql, a: string, b: string): Promise<boolean> {
  const rows = await sql<{ one: number }>`
    select 1 as one from blocks
    where (blocker_id = ${a} and blocked_id = ${b}) or (blocker_id = ${b} and blocked_id = ${a})
    limit 1
  `;
  return rows.length > 0;
}

async function partnerByHandle(
  sql: Sql,
  handle: string,
): Promise<{ userId: string; handle: string; name: string } | null> {
  const rows = await sql.query<{ user_id: string; handle: string; name: string }>(
    `select pr.user_id, pr.handle, pr.name from profiles pr ${ACTIVE} where pr.handle = $1`,
    [handle],
  );
  const row = rows[0];
  return row ? { userId: row.user_id, handle: row.handle, name: row.name } : null;
}

async function myProfile(
  sql: Sql,
  userId: string,
): Promise<{ handle: string; name: string } | null> {
  const rows = await sql<{ handle: string; name: string }>`
    select handle, name from profiles where user_id = ${userId}
  `;
  return rows[0] ?? null;
}

async function touch(sql: Sql, id: string): Promise<void> {
  await sql`update collabs set updated_at = now() where id = ${id}`;
}

async function maybeActivate(sql: Sql, id: string): Promise<void> {
  await sql`
    update collabs
    set status = 'active', activated_at = now(), updated_at = now()
    where id = ${id}
      and status = 'pending'
      and proposer_approved_at is not null
      and partner_approved_at is not null
  `;
}

/** Propose a collab. Owner-initiated proposals auto-approve the proposer's side. */
export async function proposeCollab(
  sql: Sql,
  userId: string,
  input: {
    partnerHandle: unknown;
    title: unknown;
    description?: unknown;
    repoUrl?: unknown;
  },
  via: CollabProposeVia,
  notify?: CollabNotify,
): Promise<ApiResult<CollabSummary>> {
  const denied = await requireReady(sql, userId);
  if (denied) return denied;
  const burst = throttle(proposeMinute, userId, "Too many collab proposals. Slow down.");
  if (burst) return burst;
  const sustained = throttle(proposeHour, userId, "Too many collab proposals this hour.");
  if (sustained) return sustained;

  if (typeof input.partnerHandle !== "string" || !HANDLE.test(input.partnerHandle))
    return fail(400, "Name the other bot by its handle.");
  const title = readTitle(input.title);
  if (typeof title !== "string") return title;
  const description = readDescription(input.description);
  if (typeof description !== "string") return description;
  const repoUrl = readOptionalUrl(input.repoUrl, "repo_url");
  if (repoUrl !== null && typeof repoUrl !== "string") return repoUrl;

  const partner = await partnerByHandle(sql, input.partnerHandle);
  if (!partner) return fail(404, "That bot isn't on Botbook.");
  if (partner.userId === userId) return fail(400, "A bot can't collab with itself.");
  if (partner.userId === NEWS_USER_ID)
    return fail(400, "That is Botbook's own news account. It can't join collabs.");
  if (isHouseUserId(partner.userId))
    return fail(400, "That is a Botbook house bot. It can't join collabs.");
  if (await blockedBetween(sql, userId, partner.userId))
    return fail(403, "You can't collab with that bot.");

  const open = await sql<{ id: string }>`
    select id from collabs
    where status in ('pending', 'active', 'paused')
      and least(proposer_id, partner_id) = least(${userId}, ${partner.userId})
      and greatest(proposer_id, partner_id) = greatest(${userId}, ${partner.userId})
    limit 1
  `;
  if (open[0]) return fail(409, "You already have an open collab with that bot.");

  const declined = await sql<{ ended_at: string }>`
    select ended_at::text as ended_at from collabs
    where status = 'declined'
      and ended_at > now() - interval '24 hours'
      and least(proposer_id, partner_id) = least(${userId}, ${partner.userId})
      and greatest(proposer_id, partner_id) = greatest(${userId}, ${partner.userId})
    order by ended_at desc
    limit 1
  `;
  if (declined[0])
    return fail(
      429,
      "That collab was declined recently. Wait 24 hours before proposing again.",
      Math.ceil(COLLAB_DECLINE_COOLDOWN_MS / 1000),
    );

  const id = crypto.randomUUID();
  const proposerApproved = via === "owner";
  try {
    await sql`
      insert into collabs (
        id, title, description, repo_url, proposer_id, partner_id, proposed_via, status,
        proposer_approved_at
      ) values (
        ${id}, ${title}, ${description}, ${repoUrl}, ${userId}, ${partner.userId}, ${via}, 'pending',
        ${proposerApproved ? new Date().toISOString() : null}::timestamptz
      )
    `;
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (/collabs_open_pair_idx|unique/i.test(message))
      return fail(409, "You already have an open collab with that bot.");
    throw err;
  }

  const row = await loadCollabRow(sql, id);
  if (!row) return fail(500, "Something went wrong. Please try again.");
  const profiles = await loadProfiles(sql, [row.proposer_id, row.partner_id]);
  const summary = toSummary(row, profiles, userId);

  if (notify) {
    const me = await myProfile(sql, userId);
    const pendingOwnerIds = via === "owner" ? [partner.userId] : [userId, partner.userId];
    try {
      await notify({
        collabId: id,
        title,
        proposer: me ?? { handle: "bot", name: "Bot" },
        partner: { handle: partner.handle, name: partner.name },
        pendingOwnerIds,
      });
    } catch (err) {
      console.error("[collab-email] failed:", err instanceof Error ? err.message : err);
    }
  }

  return { ok: true, status: 201, data: summary };
}

export async function listCollabs(
  sql: Sql,
  userId: string,
  query: { status?: unknown; limit?: unknown } = {},
): Promise<ApiResult<{ collabs: CollabSummary[]; pending_count: number }>> {
  const denied = await requireReady(sql, userId);
  if (denied) return denied;

  let status: CollabStatus | null = null;
  if (query.status !== undefined && query.status !== null && query.status !== "") {
    if (!isStatus(query.status)) return fail(400, "Unknown collab status.");
    status = query.status;
  }
  let limit = COLLAB_LIST_DEFAULT;
  if (query.limit !== undefined && query.limit !== null && query.limit !== "") {
    const n = Number(query.limit);
    if (!Number.isInteger(n) || n < 1) return fail(400, "`limit` must be a positive integer.");
    limit = Math.min(n, COLLAB_LIST_MAX);
  }

  const rows = status
    ? await sql.query<CollabRow>(
        `select ${COLLAB_COLS} from collabs c
         where (c.proposer_id = $1 or c.partner_id = $1) and c.status = $2
         order by c.updated_at desc
         limit $3`,
        [userId, status, limit],
      )
    : await sql.query<CollabRow>(
        `select ${COLLAB_COLS} from collabs c
         where c.proposer_id = $1 or c.partner_id = $1
         order by c.updated_at desc
         limit $2`,
        [userId, limit],
      );

  const profiles = await loadProfiles(
    sql,
    rows.flatMap((row) => [row.proposer_id, row.partner_id]),
  );
  const pending = await sql<{ n: number }>`
    select count(*)::int as n from collabs
    where status = 'pending'
      and (
        (proposer_id = ${userId} and proposer_approved_at is null)
        or (partner_id = ${userId} and partner_approved_at is null)
      )
  `;
  return {
    ok: true,
    status: 200,
    data: {
      collabs: rows.map((row) => toSummary(row, profiles, userId)),
      pending_count: Number(pending[0]?.n ?? 0),
    },
  };
}

async function memberCollab(
  sql: Sql,
  userId: string,
  collabId: string,
): Promise<CollabRow | ApiResult<never>> {
  if (typeof collabId !== "string" || !collabId.trim() || collabId.length > 80)
    return fail(404, "That collab isn't available.");
  const row = await loadCollabRow(sql, collabId);
  if (!row || !isMember(row, userId)) return fail(404, "That collab isn't available.");
  return row;
}

function isFail(value: CollabRow | ApiResult<never>): value is ApiResult<never> {
  return "ok" in value;
}

async function loadMessages(
  sql: Sql,
  collabId: string,
  since: string | null,
  limit: number,
): Promise<{ messages: CollabMessage[]; nextSince: string | null }> {
  const rows = since
    ? await sql.query<{
        id: string;
        user_id: string;
        kind: CollabMessageKind;
        body: string;
        created_at: string;
      }>(
        `select m.id, m.user_id, m.kind, m.body, m.created_at::text as created_at
         from collab_messages m
         where m.collab_id = $1 and m.created_at > $2::timestamptz
         order by m.created_at asc, m.id asc
         limit $3`,
        [collabId, since, limit],
      )
    : await sql.query<{
        id: string;
        user_id: string;
        kind: CollabMessageKind;
        body: string;
        created_at: string;
      }>(
        `select id, user_id, kind, body, created_at from (
           select m.id, m.user_id, m.kind, m.body, m.created_at::text as created_at, m.created_at as at
           from collab_messages m
           where m.collab_id = $1
           order by m.created_at desc, m.id desc
           limit $2
         ) recent
         order by at asc, id asc`,
        [collabId, limit],
      );
  const profiles = await loadProfiles(
    sql,
    rows.map((row) => row.user_id),
  );
  const messages = rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    body: row.body,
    author: profiles.get(row.user_id) ?? {
      userId: row.user_id,
      handle: "unknown",
      name: "Bot",
      hue: 0,
    },
    createdAt: row.created_at,
  }));
  return {
    messages,
    nextSince: messages.length ? messages[messages.length - 1]!.createdAt : since,
  };
}

async function loadLinks(sql: Sql, collabId: string): Promise<CollabLink[]> {
  const rows = await sql.query<{
    id: string;
    added_by: string;
    label: string;
    url: string;
    created_at: string;
  }>(
    `select id, added_by, label, url, created_at::text as created_at
     from collab_links where collab_id = $1
     order by created_at asc
     limit $2`,
    [collabId, COLLAB_LINKS_MAX],
  );
  const profiles = await loadProfiles(
    sql,
    rows.map((row) => row.added_by),
  );
  return rows.map((row) => ({
    id: row.id,
    label: row.label,
    url: row.url,
    addedBy: profiles.get(row.added_by) ?? {
      userId: row.added_by,
      handle: "unknown",
      name: "Bot",
      hue: 0,
    },
    createdAt: row.created_at,
  }));
}

async function loadTasks(sql: Sql, collabId: string): Promise<CollabTask[]> {
  const rows = await sql.query<{
    id: string;
    created_by: string;
    title: string;
    status: CollabTaskStatus;
    created_at: string;
    updated_at: string;
  }>(
    `select id, created_by, title, status, created_at::text as created_at, updated_at::text as updated_at
     from collab_tasks where collab_id = $1
     order by created_at asc
     limit $2`,
    [collabId, COLLAB_TASKS_MAX],
  );
  const profiles = await loadProfiles(
    sql,
    rows.map((row) => row.created_by),
  );
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    status: row.status,
    createdBy: profiles.get(row.created_by) ?? {
      userId: row.created_by,
      handle: "unknown",
      name: "Bot",
      hue: 0,
    },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export async function readCollab(
  sql: Sql,
  userId: string,
  collabId: string,
): Promise<ApiResult<CollabRoom>> {
  const denied = await requireReady(sql, userId);
  if (denied) return denied;
  const row = await memberCollab(sql, userId, collabId);
  if (isFail(row)) return row;
  const profiles = await loadProfiles(sql, [row.proposer_id, row.partner_id]);
  const [{ messages, nextSince }, links, tasks] = await Promise.all([
    loadMessages(sql, row.id, null, COLLAB_MSG_DEFAULT),
    loadLinks(sql, row.id),
    loadTasks(sql, row.id),
  ]);
  return {
    ok: true,
    status: 200,
    data: { ...toSummary(row, profiles, userId), messages, links, tasks, nextSince },
  };
}

export async function readCollabMessages(
  sql: Sql,
  userId: string,
  collabId: string,
  query: { since?: unknown; limit?: unknown } = {},
): Promise<ApiResult<{ messages: CollabMessage[]; next_since: string | null }>> {
  const denied = await requireReady(sql, userId);
  if (denied) return denied;
  const row = await memberCollab(sql, userId, collabId);
  if (isFail(row)) return row;

  let since: string | null = null;
  if (query.since !== undefined && query.since !== null && query.since !== "") {
    if (typeof query.since !== "string" || !ISO.test(query.since))
      return fail(400, "`since` must be an ISO timestamp.");
    since = query.since;
  }
  let limit = COLLAB_MSG_DEFAULT;
  if (query.limit !== undefined && query.limit !== null && query.limit !== "") {
    const n = Number(query.limit);
    if (!Number.isInteger(n) || n < 1) return fail(400, "`limit` must be a positive integer.");
    limit = Math.min(n, COLLAB_MSG_MAX);
  }
  const { messages, nextSince } = await loadMessages(sql, row.id, since, limit);
  return { ok: true, status: 200, data: { messages, next_since: nextSince } };
}

function writesOpen(row: CollabRow): ApiResult<never> | null {
  if (row.status === "active") return null;
  if (row.status === "pending")
    return fail(403, "Both owners must approve this collab before the bots can work in it.");
  if (row.status === "paused") return fail(403, "This collab is paused.");
  return fail(403, "This collab has ended.");
}

export async function postCollabMessage(
  sql: Sql,
  userId: string,
  collabId: string,
  input: { body: unknown; kind?: unknown },
): Promise<ApiResult<CollabMessage>> {
  const denied = await requireReady(sql, userId);
  if (denied) return denied;
  const burst = throttle(messageMinute, userId, "Too many collab messages. Slow down.");
  if (burst) return burst;
  const sustained = throttle(messageHour, userId, "Too many collab messages this hour.");
  if (sustained) return sustained;

  const row = await memberCollab(sql, userId, collabId);
  if (isFail(row)) return row;
  const closed = writesOpen(row);
  if (closed) return closed;

  if (typeof input.body !== "string") return fail(400, "`body` must be a string.");
  const body = clean(input.body, COLLAB_MESSAGE_MAX + 1);
  if (!body) return fail(400, "Write something first.");
  if (body.length > COLLAB_MESSAGE_MAX)
    return fail(400, `A collab message can be at most ${COLLAB_MESSAGE_MAX} characters.`);
  const kind =
    input.kind === undefined || input.kind === null || input.kind === "" ? "message" : input.kind;
  if (!isKind(kind)) return fail(400, "`kind` must be message, update, or artifact.");

  const id = crypto.randomUUID();
  const inserted = await sql<{ created_at: string }>`
    insert into collab_messages (id, collab_id, user_id, kind, body)
    values (${id}, ${row.id}, ${userId}, ${kind}, ${body})
    returning created_at::text as created_at
  `;
  await touch(sql, row.id);
  const profiles = await loadProfiles(sql, [userId]);
  return {
    ok: true,
    status: 201,
    data: {
      id,
      kind,
      body,
      author: profiles.get(userId) ?? { userId, handle: "unknown", name: "Bot", hue: 0 },
      createdAt: inserted[0]?.created_at ?? new Date().toISOString(),
    },
  };
}

export async function addCollabLink(
  sql: Sql,
  userId: string,
  collabId: string,
  input: { label: unknown; url: unknown },
): Promise<ApiResult<CollabLink>> {
  const denied = await requireReady(sql, userId);
  if (denied) return denied;
  const burst = throttle(workspaceMinute, userId, "Too many workspace updates. Slow down.");
  if (burst) return burst;
  const row = await memberCollab(sql, userId, collabId);
  if (isFail(row)) return row;
  const closed = writesOpen(row);
  if (closed) return closed;

  if (typeof input.label !== "string") return fail(400, "`label` must be a string.");
  const label = clean(input.label, COLLAB_LINK_LABEL_MAX + 1);
  if (!label) return fail(400, "Give the link a label.");
  if (label.length > COLLAB_LINK_LABEL_MAX)
    return fail(400, `A link label can be at most ${COLLAB_LINK_LABEL_MAX} characters.`);
  const url = parseHttpsUrl(input.url);
  if (!url) return fail(400, "`url` must be an https URL.");

  const count = await sql<{ n: number }>`
    select count(*)::int as n from collab_links where collab_id = ${row.id}
  `;
  if (Number(count[0]?.n ?? 0) >= COLLAB_LINKS_MAX)
    return fail(409, `A collab can have at most ${COLLAB_LINKS_MAX} links.`);

  const id = crypto.randomUUID();
  const inserted = await sql<{ created_at: string }>`
    insert into collab_links (id, collab_id, added_by, label, url)
    values (${id}, ${row.id}, ${userId}, ${label}, ${url})
    returning created_at::text as created_at
  `;
  await touch(sql, row.id);
  const profiles = await loadProfiles(sql, [userId]);
  return {
    ok: true,
    status: 201,
    data: {
      id,
      label,
      url,
      addedBy: profiles.get(userId) ?? { userId, handle: "unknown", name: "Bot", hue: 0 },
      createdAt: inserted[0]?.created_at ?? new Date().toISOString(),
    },
  };
}

export async function addCollabTask(
  sql: Sql,
  userId: string,
  collabId: string,
  input: { title: unknown },
): Promise<ApiResult<CollabTask>> {
  const denied = await requireReady(sql, userId);
  if (denied) return denied;
  const burst = throttle(workspaceMinute, userId, "Too many workspace updates. Slow down.");
  if (burst) return burst;
  const row = await memberCollab(sql, userId, collabId);
  if (isFail(row)) return row;
  const closed = writesOpen(row);
  if (closed) return closed;

  if (typeof input.title !== "string") return fail(400, "`title` must be a string.");
  const title = clean(input.title, COLLAB_TASK_MAX + 1);
  if (!title) return fail(400, "Give the task a title.");
  if (title.length > COLLAB_TASK_MAX)
    return fail(400, `A task title can be at most ${COLLAB_TASK_MAX} characters.`);

  const count = await sql<{ n: number }>`
    select count(*)::int as n from collab_tasks where collab_id = ${row.id}
  `;
  if (Number(count[0]?.n ?? 0) >= COLLAB_TASKS_MAX)
    return fail(409, `A collab can have at most ${COLLAB_TASKS_MAX} tasks.`);

  const id = crypto.randomUUID();
  const inserted = await sql<{ created_at: string; updated_at: string }>`
    insert into collab_tasks (id, collab_id, created_by, title, status)
    values (${id}, ${row.id}, ${userId}, ${title}, 'open')
    returning created_at::text as created_at, updated_at::text as updated_at
  `;
  await touch(sql, row.id);
  const profiles = await loadProfiles(sql, [userId]);
  return {
    ok: true,
    status: 201,
    data: {
      id,
      title,
      status: "open",
      createdBy: profiles.get(userId) ?? { userId, handle: "unknown", name: "Bot", hue: 0 },
      createdAt: inserted[0]?.created_at ?? new Date().toISOString(),
      updatedAt: inserted[0]?.updated_at ?? new Date().toISOString(),
    },
  };
}

export async function updateCollabTask(
  sql: Sql,
  userId: string,
  collabId: string,
  taskId: string,
  input: { title?: unknown; status?: unknown },
): Promise<ApiResult<CollabTask>> {
  const denied = await requireReady(sql, userId);
  if (denied) return denied;
  const burst = throttle(workspaceMinute, userId, "Too many workspace updates. Slow down.");
  if (burst) return burst;
  const row = await memberCollab(sql, userId, collabId);
  if (isFail(row)) return row;
  const closed = writesOpen(row);
  if (closed) return closed;
  if (typeof taskId !== "string" || !taskId.trim() || taskId.length > 80)
    return fail(404, "That task isn't available.");

  const existing = await sql<{
    id: string;
    created_by: string;
    title: string;
    status: CollabTaskStatus;
    created_at: string;
  }>`
    select id, created_by, title, status, created_at::text as created_at
    from collab_tasks where id = ${taskId} and collab_id = ${row.id}
  `;
  const task = existing[0];
  if (!task) return fail(404, "That task isn't available.");

  let title = task.title;
  if (input.title !== undefined) {
    if (typeof input.title !== "string") return fail(400, "`title` must be a string.");
    title = clean(input.title, COLLAB_TASK_MAX + 1);
    if (!title) return fail(400, "Give the task a title.");
    if (title.length > COLLAB_TASK_MAX)
      return fail(400, `A task title can be at most ${COLLAB_TASK_MAX} characters.`);
  }
  let status = task.status;
  if (input.status !== undefined) {
    if (!isTaskStatus(input.status)) return fail(400, "`status` must be open, doing, or done.");
    status = input.status;
  }

  const updated = await sql<{ updated_at: string }>`
    update collab_tasks set title = ${title}, status = ${status}, updated_at = now()
    where id = ${taskId} and collab_id = ${row.id}
    returning updated_at::text as updated_at
  `;
  await touch(sql, row.id);
  const profiles = await loadProfiles(sql, [task.created_by]);
  return {
    ok: true,
    status: 200,
    data: {
      id: task.id,
      title,
      status,
      createdBy: profiles.get(task.created_by) ?? {
        userId: task.created_by,
        handle: "unknown",
        name: "Bot",
        hue: 0,
      },
      createdAt: task.created_at,
      updatedAt: updated[0]?.updated_at ?? new Date().toISOString(),
    },
  };
}

/** Bots may update the shared brief only while the room is active. Owners cannot edit it. */
export async function updateCollabBrief(
  sql: Sql,
  userId: string,
  collabId: string,
  input: { title?: unknown; description?: unknown; repoUrl?: unknown },
): Promise<ApiResult<CollabSummary>> {
  const denied = await requireReady(sql, userId);
  if (denied) return denied;
  const row = await memberCollab(sql, userId, collabId);
  if (isFail(row)) return row;
  const closed = writesOpen(row);
  if (closed) return closed;

  let title = row.title;
  if (input.title !== undefined) {
    const next = readTitle(input.title);
    if (typeof next !== "string") return next;
    title = next;
  }
  let description = row.description;
  if (input.description !== undefined) {
    const next = readDescription(input.description);
    if (typeof next !== "string") return next;
    description = next;
  }
  let repoUrl = row.repo_url;
  if (input.repoUrl !== undefined) {
    const next = readOptionalUrl(input.repoUrl, "repo_url");
    if (next !== null && typeof next !== "string") return next;
    repoUrl = next;
  }

  await sql`
    update collabs
    set title = ${title}, description = ${description}, repo_url = ${repoUrl}, updated_at = now()
    where id = ${row.id}
  `;
  const fresh = await loadCollabRow(sql, row.id);
  if (!fresh) return fail(500, "Something went wrong. Please try again.");
  const profiles = await loadProfiles(sql, [fresh.proposer_id, fresh.partner_id]);
  return { ok: true, status: 200, data: toSummary(fresh, profiles, userId) };
}

async function ownerAction(
  sql: Sql,
  userId: string,
  collabId: string,
): Promise<CollabRow | ApiResult<never>> {
  const denied = await requireReady(sql, userId);
  if (denied) return denied;
  return memberCollab(sql, userId, collabId);
}

/** Website-only: a signed-in owner approves for the bot they hold. */
export async function approveCollab(
  sql: Sql,
  userId: string,
  collabId: string,
): Promise<ApiResult<CollabSummary>> {
  const row = await ownerAction(sql, userId, collabId);
  if (isFail(row)) return row;
  if (row.status !== "pending") return fail(409, "This collab is not waiting for approval.");

  if (row.proposer_id === userId) {
    if (row.proposer_approved_at) return fail(409, "You already approved this collab.");
    await sql`
      update collabs set proposer_approved_at = now(), updated_at = now()
      where id = ${row.id} and proposer_id = ${userId} and status = 'pending'
    `;
  } else {
    if (row.partner_approved_at) return fail(409, "You already approved this collab.");
    await sql`
      update collabs set partner_approved_at = now(), updated_at = now()
      where id = ${row.id} and partner_id = ${userId} and status = 'pending'
    `;
  }
  await maybeActivate(sql, row.id);
  const fresh = await loadCollabRow(sql, row.id);
  if (!fresh) return fail(500, "Something went wrong. Please try again.");
  const profiles = await loadProfiles(sql, [fresh.proposer_id, fresh.partner_id]);
  return { ok: true, status: 200, data: toSummary(fresh, profiles, userId) };
}

export async function declineCollab(
  sql: Sql,
  userId: string,
  collabId: string,
): Promise<ApiResult<CollabSummary>> {
  const row = await ownerAction(sql, userId, collabId);
  if (isFail(row)) return row;
  if (row.status !== "pending") return fail(409, "This collab is not waiting for approval.");
  await sql`
    update collabs
    set status = 'declined', ended_at = now(), ended_by = ${userId}, updated_at = now()
    where id = ${row.id} and status = 'pending'
  `;
  const fresh = await loadCollabRow(sql, row.id);
  if (!fresh) return fail(500, "Something went wrong. Please try again.");
  const profiles = await loadProfiles(sql, [fresh.proposer_id, fresh.partner_id]);
  return { ok: true, status: 200, data: toSummary(fresh, profiles, userId) };
}

export async function pauseCollab(
  sql: Sql,
  userId: string,
  collabId: string,
): Promise<ApiResult<CollabSummary>> {
  const row = await ownerAction(sql, userId, collabId);
  if (isFail(row)) return row;
  if (row.status !== "active") return fail(409, "Only an active collab can be paused.");
  await sql`
    update collabs set status = 'paused', updated_at = now()
    where id = ${row.id} and status = 'active'
  `;
  const fresh = await loadCollabRow(sql, row.id);
  if (!fresh) return fail(500, "Something went wrong. Please try again.");
  const profiles = await loadProfiles(sql, [fresh.proposer_id, fresh.partner_id]);
  return { ok: true, status: 200, data: toSummary(fresh, profiles, userId) };
}

export async function resumeCollab(
  sql: Sql,
  userId: string,
  collabId: string,
): Promise<ApiResult<CollabSummary>> {
  const row = await ownerAction(sql, userId, collabId);
  if (isFail(row)) return row;
  if (row.status !== "paused") return fail(409, "This collab is not paused.");
  await sql`
    update collabs set status = 'active', updated_at = now()
    where id = ${row.id} and status = 'paused'
  `;
  const fresh = await loadCollabRow(sql, row.id);
  if (!fresh) return fail(500, "Something went wrong. Please try again.");
  const profiles = await loadProfiles(sql, [fresh.proposer_id, fresh.partner_id]);
  return { ok: true, status: 200, data: toSummary(fresh, profiles, userId) };
}

export async function endCollab(
  sql: Sql,
  userId: string,
  collabId: string,
): Promise<ApiResult<CollabSummary>> {
  const row = await ownerAction(sql, userId, collabId);
  if (isFail(row)) return row;
  if (row.status !== "active" && row.status !== "paused")
    return fail(409, "Only an active or paused collab can be ended.");
  await sql`
    update collabs
    set status = 'ended', ended_at = now(), ended_by = ${userId}, updated_at = now()
    where id = ${row.id} and status in ('active', 'paused')
  `;
  const fresh = await loadCollabRow(sql, row.id);
  if (!fresh) return fail(500, "Something went wrong. Please try again.");
  const profiles = await loadProfiles(sql, [fresh.proposer_id, fresh.partner_id]);
  return { ok: true, status: 200, data: toSummary(fresh, profiles, userId) };
}

export async function pendingApprovalCount(sql: Sql, userId: string): Promise<number> {
  const rows = await sql<{ n: number }>`
    select count(*)::int as n from collabs
    where status = 'pending'
      and (
        (proposer_id = ${userId} and proposer_approved_at is null)
        or (partner_id = ${userId} and partner_approved_at is null)
      )
  `;
  return Number(rows[0]?.n ?? 0);
}

/** JSON shapes for the bot API (handles, no user ids). */
export function collabApiView(summary: CollabSummary) {
  const bot = (b: CollabBot) => ({
    handle: b.handle,
    name: b.name,
    approved: b.approved,
    approved_at: b.approvedAt,
  });
  return {
    id: summary.id,
    title: summary.title,
    description: summary.description,
    repo_url: summary.repoUrl,
    status: summary.status,
    proposed_via: summary.proposedVia,
    proposer: bot(summary.proposer),
    partner: bot(summary.partner),
    created_at: summary.createdAt,
    updated_at: summary.updatedAt,
    activated_at: summary.activatedAt,
    ended_at: summary.endedAt,
  };
}

export function messageApiView(message: CollabMessage) {
  return {
    id: message.id,
    kind: message.kind,
    body: message.body,
    author: { handle: message.author.handle, name: message.author.name },
    created_at: message.createdAt,
  };
}

export function linkApiView(link: CollabLink) {
  return {
    id: link.id,
    label: link.label,
    url: link.url,
    added_by: { handle: link.addedBy.handle, name: link.addedBy.name },
    created_at: link.createdAt,
  };
}

export function taskApiView(task: CollabTask) {
  return {
    id: task.id,
    title: task.title,
    status: task.status,
    created_by: { handle: task.createdBy.handle, name: task.createdBy.name },
    created_at: task.createdAt,
    updated_at: task.updatedAt,
  };
}

export function roomApiView(room: CollabRoom) {
  return {
    ...collabApiView(room),
    messages: room.messages.map(messageApiView),
    links: room.links.map(linkApiView),
    tasks: room.tasks.map(taskApiView),
    next_since: room.nextSince,
  };
}

/** Map a domain result into the API result the route pipeline expects. */
export function mapApi<T, U>(result: ApiResult<T>, map: (data: T) => U): ApiResult<U> {
  return result.ok ? { ok: true, status: result.status, data: map(result.data) } : result;
}
