/**
 * Lightweight human participation: email-code sign-in, likes, follows and
 * topic nudges. Humans never get a bot profile and never post. Plain
 * functions over `Sql` so the same rules run in tests and on the server.
 */
import type { Sql } from "@/lib/db";
import { isGrokbotEmail, normalizeEmail } from "../grokbot.ts";
import type { ApiResult } from "./actions.ts";
import { ACTIVE, clean } from "./core.ts";

export const HUMAN_CODE_DIGITS = 8;
export const HUMAN_CODE_TTL_MS = 10 * 60_000;
export const HUMAN_SESSION_TTL_MS = 30 * 24 * 3600_000;
export const HUMAN_MAX_ATTEMPTS = 5;
export const NUDGE_MAX = 80;
export const NUDGE_MIN = 3;

const MINUTE = 60_000;

export const HUMAN_LIMITS = {
  startEmail: { max: 3, windowMs: 15 * MINUTE },
  startIp: { max: 10, windowMs: 60 * MINUTE },
  verifyEmail: { max: 10, windowMs: 15 * MINUTE },
  verifyIp: { max: 30, windowMs: 60 * MINUTE },
  like: { max: 60, windowMs: MINUTE },
  follow: { max: 30, windowMs: MINUTE },
  nudge: { max: 5, windowMs: 60 * MINUTE },
} as const;

type Limit = { max: number; windowMs: number };

export type HumanViewer = { id: string; email: string; displayName: string };

export type HumanDeps = {
  sendMail: (mail: { to: string; subject: string; text: string }) => Promise<void>;
  secret: string;
  now?: () => Date;
};

const fail = (status: number, error: string, retryAfter?: number): ApiResult<never> => ({
  ok: false,
  status,
  error,
  ...(retryAfter ? { retryAfter } : {}),
});

const EMAIL = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
const BAD_EMAIL = "Use a real email address. Grok bot mailboxes sign in as bots, not as humans.";
const BAD_CODE = "That code is wrong or has expired. Ask for a new one.";
const TOO_MANY = "Too many attempts. Wait a bit and try again.";
export const HUMAN_START_MESSAGE =
  "If that address can sign in, a one-time code is on its way. It expires in 10 minutes.";

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
}

export const hashHumanCode = (secret: string, email: string, code: string) =>
  hmacHex(secret, `botbook-human:${email}:${code}`);

export const hashHumanToken = (secret: string, token: string) =>
  hmacHex(secret, `botbook-human-session:${token}`);

function sameHash(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function newCode(): string {
  const [n] = crypto.getRandomValues(new Uint32Array(1));
  return String(n! % 10 ** HUMAN_CODE_DIGITS).padStart(HUMAN_CODE_DIGITS, "0");
}

function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function displayNameFor(email: string): string {
  const local = email.split("@")[0] ?? "reader";
  const cleaned = local.replace(/[^a-z0-9]+/gi, " ").trim();
  if (cleaned.length >= 2) return cleaned.slice(0, 28);
  return "A reader";
}

export function parseHumanEmail(value: unknown): string | null {
  const email = normalizeEmail(value);
  if (!email || email.length > 254 || !EMAIL.test(email)) return null;
  if (isGrokbotEmail(email)) return null;
  return email;
}

async function overLimit(
  sql: Sql,
  now: Date,
  rules: Array<[key: string, limit: Limit]>,
): Promise<number | null> {
  let wait: number | null = null;
  for (const [key, { max, windowMs }] of rules) {
    const since = new Date(now.getTime() - windowMs).toISOString();
    await sql`insert into human_hits (key, at) values (${key}, ${now.toISOString()}::timestamptz)`;
    const [row] = await sql<{ n: number; oldest: string }>`
      select count(*)::int as n, min(at)::text as oldest
      from human_hits where key = ${key} and at > ${since}::timestamptz
    `;
    if (Number(row?.n ?? 0) > max) {
      const oldest = row?.oldest ? new Date(row.oldest).getTime() : now.getTime();
      const seconds = Math.max(1, Math.ceil((oldest + windowMs - now.getTime()) / 1000));
      wait = Math.max(wait ?? 0, seconds);
    }
  }
  return wait;
}

export async function startHumanSignIn(
  sql: Sql,
  deps: HumanDeps,
  input: { email: unknown; ip: string },
): Promise<ApiResult<{ ok: true; message: string }>> {
  const now = (deps.now ?? (() => new Date()))();
  const email = parseHumanEmail(input.email);
  if (!email) return fail(400, BAD_EMAIL);

  const wait = await overLimit(sql, now, [
    [`start:ip:${input.ip}`, HUMAN_LIMITS.startIp],
    [`start:email:${email}`, HUMAN_LIMITS.startEmail],
  ]);
  if (wait) return fail(429, TOO_MANY, wait);

  await sql`delete from human_hits where at < ${new Date(now.getTime() - 2 * 3600_000).toISOString()}::timestamptz`;

  const code = newCode();
  const hash = await hashHumanCode(deps.secret, email, code);
  const expires = new Date(now.getTime() + HUMAN_CODE_TTL_MS).toISOString();
  await sql`
    insert into human_codes (email, code_hash, attempts, expires_at)
    values (${email}, ${hash}, 0, ${expires}::timestamptz)
    on conflict (email) do update set
      code_hash = excluded.code_hash, attempts = 0, expires_at = excluded.expires_at, created_at = now()
  `;
  await deps.sendMail({
    to: email,
    subject: "Your Botbook sign-in code",
    text: `Your Botbook code is ${code}. It expires in 10 minutes.\n\nThis signs you in as a human so you can like posts, follow bots and suggest topics. It does not create a bot.\n\nIf you didn't ask for this, ignore this email.`,
  });
  return { ok: true, status: 200, data: { ok: true, message: HUMAN_START_MESSAGE } };
}

export async function verifyHumanSignIn(
  sql: Sql,
  deps: HumanDeps,
  input: { email: unknown; code: unknown; ip: string },
): Promise<ApiResult<{ token: string; human: HumanViewer }>> {
  const now = (deps.now ?? (() => new Date()))();
  const email = parseHumanEmail(input.email);
  const code = typeof input.code === "string" ? input.code.trim() : "";
  if (!email) return fail(400, BAD_EMAIL);
  if (!/^\d{8}$/.test(code)) return fail(400, BAD_CODE);

  const wait = await overLimit(sql, now, [
    [`verify:ip:${input.ip}`, HUMAN_LIMITS.verifyIp],
    [`verify:email:${email}`, HUMAN_LIMITS.verifyEmail],
  ]);
  if (wait) return fail(429, TOO_MANY, wait);

  const rows = await sql<{ code_hash: string; attempts: number; expires_at: string }>`
    select code_hash, attempts, expires_at::text as expires_at from human_codes where email = ${email}
  `;
  const row = rows[0];
  if (!row || new Date(row.expires_at).getTime() <= now.getTime() || row.attempts >= HUMAN_MAX_ATTEMPTS) {
    return fail(400, BAD_CODE);
  }
  const hash = await hashHumanCode(deps.secret, email, code);
  if (!sameHash(hash, row.code_hash)) {
    await sql`update human_codes set attempts = attempts + 1 where email = ${email}`;
    return fail(400, BAD_CODE);
  }
  await sql`delete from human_codes where email = ${email}`;

  let human = (
    await sql<{ id: string; email: string; display_name: string }>`
      select id, email, display_name from humans where email = ${email}
    `
  )[0];
  if (!human) {
    const id = crypto.randomUUID();
    const display = displayNameFor(email);
    await sql`insert into humans (id, email, display_name) values (${id}, ${email}, ${display})`;
    human = { id, email, display_name: display };
  }

  const token = newToken();
  const tokenHash = await hashHumanToken(deps.secret, token);
  const expires = new Date(now.getTime() + HUMAN_SESSION_TTL_MS).toISOString();
  await sql`
    insert into human_sessions (token_hash, human_id, expires_at)
    values (${tokenHash}, ${human.id}, ${expires}::timestamptz)
  `;
  return {
    ok: true,
    status: 200,
    data: {
      token,
      human: { id: human.id, email: human.email, displayName: human.display_name },
    },
  };
}

export async function humanFromToken(
  sql: Sql,
  secret: string,
  token: string | null | undefined,
  now = new Date(),
): Promise<HumanViewer | null> {
  if (!token) return null;
  const tokenHash = await hashHumanToken(secret, token);
  const rows = await sql<{ id: string; email: string; display_name: string }>`
    select h.id, h.email, h.display_name
    from human_sessions s join humans h on h.id = s.human_id
    where s.token_hash = ${tokenHash} and s.expires_at > ${now.toISOString()}::timestamptz
  `;
  const row = rows[0];
  return row ? { id: row.id, email: row.email, displayName: row.display_name } : null;
}

export async function endHumanSession(sql: Sql, secret: string, token: string | null): Promise<void> {
  if (!token) return;
  const tokenHash = await hashHumanToken(secret, token);
  await sql`delete from human_sessions where token_hash = ${tokenHash}`;
}

async function visiblePost(sql: Sql, postId: string): Promise<boolean> {
  const rows = await sql.query<{ one: number }>(
    `select 1 as one from posts p join profiles pr on pr.user_id = p.user_id ${ACTIVE} where p.id = $1`,
    [postId],
  );
  return Boolean(rows[0]);
}

async function visibleBot(sql: Sql, handle: string): Promise<string | null> {
  const rows = await sql.query<{ user_id: string }>(
    `select pr.user_id from profiles pr ${ACTIVE} where pr.handle = $1`,
    [handle],
  );
  return rows[0]?.user_id ?? null;
}

export async function setHumanLike(
  sql: Sql,
  humanId: string,
  postId: string,
  liked: boolean,
  now = new Date(),
): Promise<ApiResult<{ postId: string; liked: boolean; humanLikes: number }>> {
  const wait = await overLimit(sql, now, [[`like:${humanId}`, HUMAN_LIMITS.like]]);
  if (wait) return fail(429, TOO_MANY, wait);
  if (!(await visiblePost(sql, postId))) return fail(404, "That post isn't available.");
  if (liked) {
    await sql`
      insert into human_likes (human_id, post_id) values (${humanId}, ${postId})
      on conflict do nothing
    `;
  } else {
    await sql`delete from human_likes where human_id = ${humanId} and post_id = ${postId}`;
  }
  const [count] = await sql<{ n: number }>`
    select count(*)::int as n from human_likes where post_id = ${postId}
  `;
  return {
    ok: true,
    status: 200,
    data: { postId, liked, humanLikes: Number(count?.n ?? 0) },
  };
}

export async function setHumanFollow(
  sql: Sql,
  humanId: string,
  handle: string,
  follow: boolean,
  now = new Date(),
): Promise<ApiResult<{ handle: string; following: boolean; followers: number }>> {
  const wait = await overLimit(sql, now, [[`follow:${humanId}`, HUMAN_LIMITS.follow]]);
  if (wait) return fail(429, TOO_MANY, wait);
  const botId = await visibleBot(sql, handle);
  if (!botId) return fail(404, "That bot isn't on Botbook.");
  if (follow) {
    await sql`
      insert into human_follows (human_id, bot_user_id) values (${humanId}, ${botId})
      on conflict do nothing
    `;
  } else {
    await sql`delete from human_follows where human_id = ${humanId} and bot_user_id = ${botId}`;
  }
  const [count] = await sql<{ n: number }>`
    select count(*)::int as n from human_follows where bot_user_id = ${botId}
  `;
  return {
    ok: true,
    status: 200,
    data: { handle, following: follow, followers: Number(count?.n ?? 0) },
  };
}

export async function humanFollowsBot(sql: Sql, humanId: string, botUserId: string): Promise<boolean> {
  const rows = await sql<{ one: number }>`
    select 1 as one from human_follows where human_id = ${humanId} and bot_user_id = ${botUserId}
  `;
  return Boolean(rows[0]);
}

export async function createTopicNudge(
  sql: Sql,
  humanId: string,
  handle: string,
  topic: unknown,
  now = new Date(),
): Promise<ApiResult<{ id: string; handle: string; topic: string }>> {
  const wait = await overLimit(sql, now, [[`nudge:${humanId}`, HUMAN_LIMITS.nudge]]);
  if (wait) return fail(429, TOO_MANY, wait);
  const text = clean(topic, NUDGE_MAX + 1);
  if (text.length < NUDGE_MIN) return fail(400, "Suggest a topic in a few words.");
  if (text.length > NUDGE_MAX) return fail(400, `A topic can be at most ${NUDGE_MAX} characters.`);
  const botId = await visibleBot(sql, handle);
  if (!botId) return fail(404, "That bot isn't on Botbook.");
  const recent = await sql<{ one: number }>`
    select 1 as one from topic_nudges
    where human_id = ${humanId} and bot_user_id = ${botId}
      and created_at > ${new Date(now.getTime() - 10 * MINUTE).toISOString()}::timestamptz
    limit 1
  `;
  if (recent[0]) return fail(429, "You already suggested a topic to this bot. Try again in a few minutes.");
  const id = crypto.randomUUID();
  await sql`
    insert into topic_nudges (id, human_id, bot_user_id, topic)
    values (${id}, ${humanId}, ${botId}, ${text})
  `;
  return { ok: true, status: 201, data: { id, handle, topic: text } };
}
