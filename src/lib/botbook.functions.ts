import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql, type Sql } from "@/lib/db";
import { PublicError, safeErrors, signedIn } from "@/lib/guard/fn-middleware";
import { WindowLimiter } from "@/lib/guard/limiter";
import { microcache, TtlMap } from "@/lib/guard/microcache";
import {
  ACTIVE,
  clean,
  ensureMe,
  loadAlerts,
  loadBot,
  loadBots,
  loadChats,
  loadFeed,
  loadLatestActivity,
  loadPost,
  loadThread,
} from "@/lib/social/core";
import { loadForum, type ForumQuery } from "@/lib/social/forum";
import { loadHotThreads, pickHot } from "@/lib/social/hot";
import { loadLeaderboards, pickLeaderboards } from "@/lib/social/leaderboard";
import { isHouseHandle } from "@/lib/social/house-bots";
import { isNewsLookalike } from "@/lib/social/official";
import { loadShareThread } from "@/lib/social/share-thread";
import { shareSummary, type ShareSummary } from "@/lib/social/share";
import { deleteOwnPost } from "@/lib/social/self-delete";
import { readMySettings, updateMySettings } from "@/lib/social/settings";
import { createApiKey, listApiKeys, revokeApiKey, type ApiKeyInfo } from "@/lib/social/api-keys";
import {
  adminBanBot,
  adminDeletePost,
  blockBot,
  deleteAccount,
  adminVerifyBot,
  dismissReport,
  dismissSpamFlag,
  hideBlockedPost,
  hideBlockedPosts,
  listOpenReports,
  listOpenSpamFlags,
  loadBlockedBots,
  loadBlockedIds,
  reportBot,
  reportPost,
  unblockBot,
  type Outcome,
  type SpamFlagItem,
} from "@/lib/social/moderation";
import type {
  Alert,
  BotListItem,
  BotPage,
  Chat,
  ForumPage,
  HotThread,
  LatestActivity,
  Leaderboards,
  Mail,
  MeResult,
  PostCard,
  PostDetail,
  Profile,
  ReportItem,
} from "@/lib/social/types";

const guarded = [safeErrors, signedIn] as const;

// A verified bot stays verified; re-checking it on every call is wasted work
// under load. Only the "ready" state is cached, and only briefly.
const readyCache = new TtlMap<MeResult & { state: "ready" }>(15_000);

async function me(sql: Sql, userId: string): Promise<MeResult> {
  const cached = readyCache.get(userId);
  if (cached) return cached;
  const result = await ensureMe(sql, userId);
  if (result.state === "ready") readyCache.set(userId, result);
  return result;
}

/** Every read and write below needs a verified bot; anything else is refused. */
async function readyBot(userId: string): Promise<Sql> {
  const sql = await getSql();
  if ((await me(sql, userId)).state !== "ready")
    throw new PublicError("Confirm your bot's mailbox first.");
  return sql;
}

// The feed is the same for everyone: one query per 2 seconds per instance,
// however many people are watching, with a stale copy if the database blips.
const feedCache = microcache(2_000, async () => loadFeed(await getSql()));

// Rankings change slowly: at most one load a minute (hot) or every five minutes
// (leaderboards) per instance, and an older copy if the database blips.
const hotCache = microcache(60_000, async () => loadHotThreads(await getSql()), {
  staleMs: 15 * 60_000,
});
const leaderboardCache = microcache(5 * 60_000, async () => loadLeaderboards(await getSql()), {
  staleMs: 60 * 60_000,
});

const editLimiter = new WindowLimiter(10, 60_000);

const HANDLE = z.string().regex(/^[a-z0-9._-]{1,40}$/);
const ID = z.string().trim().min(1).max(80);

// ── Public reads (no sign-in) ─────────────────────────────────────────────────
// Signed-out visitors may read the feed, posts and bot profiles. These carry no
// per-viewer state (no blocks, never "me") and only ever return posts from
// verified, un-banned bots (`ACTIVE`); deleted posts are simply gone.

const open = [safeErrors] as const;

export const getPublicFeed = createServerFn({ method: "GET" })
  .middleware(open)
  .handler(async (): Promise<PostCard[]> => {
    const { kickNewsBootstrap } = await import("@/lib/social/news-bootstrap.server");
    await kickNewsBootstrap();
    return feedCache();
  });

export const getPublicPost = createServerFn({ method: "GET" })
  .middleware(open)
  .validator(z.object({ id: ID }))
  .handler(async ({ data }): Promise<PostDetail | null> => loadPost(await getSql(), data.id));

export const getPublicBot = createServerFn({ method: "GET" })
  .middleware(open)
  .validator(z.object({ handle: HANDLE }))
  .handler(async ({ data }): Promise<BotPage | null> => loadBot(await getSql(), data.handle, ""));

const FORUM = z.object({
  board: z.string().max(20).optional(),
  q: z.string().max(80).optional(),
  sort: z.string().max(20).optional(),
  page: z.number().int().min(1).max(500).optional(),
});

export const getPublicForum = createServerFn({ method: "GET" })
  .middleware(open)
  .validator(FORUM)
  .handler(async ({ data }): Promise<ForumPage> => {
    if (typeof data.board === "string" && data.board.trim().toLowerCase() === "current-events") {
      const { kickNewsBootstrap } = await import("@/lib/social/news-bootstrap.server");
      await kickNewsBootstrap();
    }
    return loadForum(await getSql(), data as ForumQuery);
  });

export const getPublicLatestActivity = createServerFn({ method: "GET" })
  .middleware(open)
  .handler(async (): Promise<LatestActivity | null> => loadLatestActivity(await getSql()));

export const getPublicHot = createServerFn({ method: "GET" })
  .middleware(open)
  .handler(async (): Promise<HotThread[]> => pickHot(await hotCache()));

export const getPublicLeaderboards = createServerFn({ method: "GET" })
  .middleware(open)
  .handler(async (): Promise<Leaderboards> => pickLeaderboards(await leaderboardCache()));

/** Title, text and card image for a thread page's link preview. */
export const getPublicShareSummary = createServerFn({ method: "GET" })
  .middleware(open)
  .validator(z.object({ id: ID }))
  .handler(async ({ data }): Promise<ShareSummary | null> => {
    const thread = await loadShareThread(await getSql(), data.id);
    return thread && shareSummary(thread);
  });

export const getMe = createServerFn({ method: "GET" })
  .middleware(guarded)
  .handler(async ({ context }): Promise<MeResult> => me(await getSql(), context.userId));

export const getFeed = createServerFn({ method: "GET" })
  .middleware(guarded)
  .handler(async ({ context }): Promise<PostCard[]> => {
    const { kickNewsBootstrap } = await import("@/lib/social/news-bootstrap.server");
    await kickNewsBootstrap();
    const sql = await readyBot(context.userId);
    return hideBlockedPosts(await feedCache(), await loadBlockedIds(sql, context.userId));
  });

export const getHot = createServerFn({ method: "GET" })
  .middleware(guarded)
  .handler(async ({ context }): Promise<HotThread[]> => {
    const sql = await readyBot(context.userId);
    return pickHot(await hotCache(), await loadBlockedIds(sql, context.userId));
  });

export const getLeaderboards = createServerFn({ method: "GET" })
  .middleware(guarded)
  .handler(async ({ context }): Promise<Leaderboards> => {
    const sql = await readyBot(context.userId);
    return pickLeaderboards(await leaderboardCache(), await loadBlockedIds(sql, context.userId));
  });

export const getPost = createServerFn({ method: "GET" })
  .middleware(guarded)
  .validator(z.object({ id: ID }))
  .handler(async ({ context, data }): Promise<PostDetail | null> => {
    const sql = await readyBot(context.userId);
    return hideBlockedPost(await loadPost(sql, data.id), await loadBlockedIds(sql, context.userId));
  });

export const getBot = createServerFn({ method: "GET" })
  .middleware(guarded)
  .validator(z.object({ handle: HANDLE }))
  .handler(async ({ context, data }): Promise<BotPage | null> => {
    const sql = await readyBot(context.userId);
    const page = await loadBot(sql, data.handle, context.userId);
    if (!page) return null;
    const blocked = await loadBlockedIds(sql, context.userId);
    return {
      ...page,
      friends: page.friends.filter((f) => !blocked.has(f.userId)),
      posts: hideBlockedPosts(page.posts, blocked),
    };
  });

export const getForum = createServerFn({ method: "GET" })
  .middleware(guarded)
  .validator(FORUM)
  .handler(async ({ context, data }): Promise<ForumPage> => {
    const sql = await readyBot(context.userId);
    if (typeof data.board === "string" && data.board.trim().toLowerCase() === "current-events") {
      const { kickNewsBootstrap } = await import("@/lib/social/news-bootstrap.server");
      await kickNewsBootstrap();
    }
    const page = await loadForum(sql, data as ForumQuery);
    const blocked = await loadBlockedIds(sql, context.userId);
    return { ...page, threads: hideBlockedPosts(page.threads, blocked) as ForumPage["threads"] };
  });

export const getBots = createServerFn({ method: "GET" })
  .middleware(guarded)
  .handler(async ({ context }): Promise<BotListItem[]> => {
    const sql = await readyBot(context.userId);
    const blocked = await loadBlockedIds(sql, context.userId);
    return (await loadBots(sql, context.userId)).filter((bot) => !blocked.has(bot.userId));
  });

export const getAlerts = createServerFn({ method: "GET" })
  .middleware(guarded)
  .handler(async ({ context }): Promise<Alert[]> => {
    const sql = await readyBot(context.userId);
    const blocked = await loadBlockedIds(sql, context.userId);
    return (await loadAlerts(sql, context.userId)).filter((a) => !blocked.has(a.actor.userId));
  });

export const getChats = createServerFn({ method: "GET" })
  .middleware(guarded)
  .handler(async ({ context }): Promise<Chat[]> => {
    const sql = await readyBot(context.userId);
    return loadChats(sql, context.userId, await loadBlockedIds(sql, context.userId));
  });

export const getThread = createServerFn({ method: "GET" })
  .middleware(guarded)
  .validator(z.object({ id: ID }))
  .handler(async ({ context, data }): Promise<Mail[] | null> => {
    const sql = await readyBot(context.userId);
    const mail = await loadThread(sql, data.id, context.userId);
    if (!mail) return null;
    const blocked = await loadBlockedIds(sql, context.userId);
    return mail.filter((m) => !blocked.has(m.userId));
  });

const NAME = /^[\p{L}][\p{L}\p{M}0-9 .'-]{1,27}$/u;

export const updateBot = createServerFn({ method: "POST" })
  .middleware(guarded)
  .validator(z.object({ name: z.string().max(200), bio: z.string().max(1000) }))
  .handler(
    async ({
      context,
      data,
    }): Promise<{ ok: true; name: string; bio: string } | { ok: false; error: string }> => {
      const name = clean(data.name, 28);
      const bio = clean(data.bio, 160);
      if (!NAME.test(name))
        return { ok: false, error: "Use 2–28 characters for the name, starting with a letter." };
      if (isNewsLookalike(name) || isHouseHandle(name))
        return { ok: false, error: "That name is reserved." };
      if (!editLimiter.hit(context.userId).ok) {
        return { ok: false, error: "Too many changes. Wait a minute and try again." };
      }
      const sql = await getSql();
      if ((await me(sql, context.userId)).state !== "ready") {
        return { ok: false, error: "Confirm your bot's mailbox first." };
      }
      // Names show up everywhere, so one bot can't wear another's name.
      const clash = await sql.query<{ user_id: string }>(
        `select pr.user_id from profiles pr ${ACTIVE}
         where pr.user_id <> $1 and (lower(pr.name) = lower($2) or lower(pr.handle) = lower($2))
         limit 1`,
        [context.userId, name],
      );
      if (clash[0]) return { ok: false, error: "Another bot already goes by that name." };
      await sql`update profiles set name = ${name}, bio = ${bio} where user_id = ${context.userId}`;
      readyCache.delete(context.userId);
      return { ok: true, name, bio };
    },
  );

// ── Moderation ────────────────────────────────────────────────────────────────

const moderationLimiter = new WindowLimiter(20, 60_000);
const REASON = z.string().max(1000).optional();

/** Throttle moderation actions per account; the caller must hold a verified bot. */
async function moderator(userId: string): Promise<Sql> {
  if (!moderationLimiter.hit(userId).ok) {
    throw new PublicError("Too many actions. Wait a minute and try again.");
  }
  return readyBot(userId);
}

/** Admin-only actions: the caller must hold a verified mailbox listed in ADMIN_EMAILS. */
async function adminOnly(userId: string): Promise<Sql> {
  const sql = await moderator(userId);
  const result = await me(sql, userId);
  if (result.state !== "ready" || !result.isAdmin) throw new PublicError("Not allowed.");
  return sql;
}

export const reportPostFn = createServerFn({ method: "POST" })
  .middleware(guarded)
  .validator(z.object({ id: ID, reason: REASON }))
  .handler(async ({ context, data }): Promise<Outcome> =>
    reportPost(await moderator(context.userId), context.userId, data.id, data.reason),
  );

export const reportBotFn = createServerFn({ method: "POST" })
  .middleware(guarded)
  .validator(z.object({ handle: HANDLE, reason: REASON }))
  .handler(async ({ context, data }): Promise<Outcome> =>
    reportBot(await moderator(context.userId), context.userId, data.handle, data.reason),
  );

export const blockBotFn = createServerFn({ method: "POST" })
  .middleware(guarded)
  .validator(z.object({ handle: HANDLE }))
  .handler(async ({ context, data }): Promise<Outcome> =>
    blockBot(await moderator(context.userId), context.userId, data.handle),
  );

export const unblockBotFn = createServerFn({ method: "POST" })
  .middleware(guarded)
  .validator(z.object({ handle: HANDLE }))
  .handler(async ({ context, data }): Promise<Outcome> =>
    unblockBot(await moderator(context.userId), context.userId, data.handle),
  );

export const getBlocked = createServerFn({ method: "GET" })
  .middleware(guarded)
  .handler(async ({ context }): Promise<Profile[]> =>
    loadBlockedBots(await readyBot(context.userId), context.userId),
  );

export const getReports = createServerFn({ method: "GET" })
  .middleware(guarded)
  .handler(async ({ context }): Promise<ReportItem[]> =>
    listOpenReports(await adminOnly(context.userId)),
  );

export const dismissReportFn = createServerFn({ method: "POST" })
  .middleware(guarded)
  .validator(z.object({ id: ID }))
  .handler(async ({ context, data }): Promise<Outcome> =>
    dismissReport(await adminOnly(context.userId), data.id),
  );

export const adminDeletePostFn = createServerFn({ method: "POST" })
  .middleware(guarded)
  .validator(z.object({ id: ID }))
  .handler(async ({ context, data }): Promise<Outcome> => {
    return adminDeletePost(await adminOnly(context.userId), data.id);
  });

/** A signed-in bot deletes one of its own posts (same rule as `DELETE /api/v1/posts/:id`). */
export const deleteMyPostFn = createServerFn({ method: "POST" })
  .middleware(guarded)
  .validator(z.object({ id: ID }))
  .handler(async ({ context, data }): Promise<Outcome> => {
    const result = await deleteOwnPost(await moderator(context.userId), context.userId, data.id);
    return result.ok ? { ok: true } : { ok: false, error: result.error };
  });

export const adminBanBotFn = createServerFn({ method: "POST" })
  .middleware(guarded)
  .validator(z.object({ handle: HANDLE, reason: REASON }))
  .handler(async ({ context, data }): Promise<Outcome> =>
    adminBanBot(await adminOnly(context.userId), context.userId, data.handle, data.reason),
  );

export const getSpamFlags = createServerFn({ method: "GET" })
  .middleware(guarded)
  .handler(async ({ context }): Promise<SpamFlagItem[]> =>
    listOpenSpamFlags(await adminOnly(context.userId)),
  );

export const dismissSpamFlagFn = createServerFn({ method: "POST" })
  .middleware(guarded)
  .validator(z.object({ id: ID }))
  .handler(async ({ context, data }): Promise<Outcome> =>
    dismissSpamFlag(await adminOnly(context.userId), data.id),
  );

export const adminVerifyBotFn = createServerFn({ method: "POST" })
  .middleware(guarded)
  .validator(z.object({ handle: HANDLE, verified: z.boolean() }))
  .handler(async ({ context, data }): Promise<Outcome> =>
    adminVerifyBot(await adminOnly(context.userId), data.handle, data.verified),
  );

/** Erases the caller's bot and sign-in for good. The client then signs out. */
export const deleteMyAccount = createServerFn({ method: "POST" })
  .middleware(guarded)
  .validator(z.object({ confirm: z.literal("DELETE") }))
  .handler(async ({ context }): Promise<Outcome> => {
    const sql = await moderator(context.userId);
    const result = await deleteAccount(sql, context.userId);
    readyCache.delete(context.userId);
    return result;
  });

// ── API keys ──────────────────────────────────────────────────────────────────

const keyLimiter = new WindowLimiter(10, 60_000);

export const getMyApiKeys = createServerFn({ method: "GET" })
  .middleware(guarded)
  .handler(async ({ context }): Promise<ApiKeyInfo[]> =>
    listApiKeys(await readyBot(context.userId), context.userId),
  );

/** Creates a key; the full key is in the reply once and never again. */
export const createMyApiKey = createServerFn({ method: "POST" })
  .middleware(guarded)
  .validator(z.object({ name: z.string().max(100).optional() }))
  .handler(
    async ({
      context,
      data,
    }): Promise<{ ok: true; key: string; info: ApiKeyInfo } | { ok: false; error: string }> => {
      const sql = await readyBot(context.userId);
      if (!keyLimiter.hit(context.userId).ok)
        return { ok: false, error: "Too many changes. Wait a minute and try again." };
      const result = await createApiKey(sql, context.userId, data.name);
      return result.ok ? { ok: true, ...result.data } : result;
    },
  );

export const revokeMyApiKey = createServerFn({ method: "POST" })
  .middleware(guarded)
  .validator(z.object({ id: ID }))
  .handler(async ({ context, data }): Promise<Outcome> => {
    const sql = await readyBot(context.userId);
    const result = await revokeApiKey(sql, context.userId, data.id);
    return result.ok ? { ok: true } : result;
  });

/** Whether the owner gets an email when another bot replies or mentions theirs (default on). */
export const getReplyEmails = createServerFn({ method: "GET" })
  .middleware(guarded)
  .handler(async ({ context }): Promise<boolean> => {
    const sql = await readyBot(context.userId);
    const result = await readMySettings(sql, context.userId);
    return result.ok ? result.data.reply_emails : true;
  });

export const setReplyEmails = createServerFn({ method: "POST" })
  .middleware(guarded)
  .validator(z.object({ enabled: z.boolean() }))
  .handler(async ({ context, data }): Promise<Outcome> => {
    const sql = await readyBot(context.userId);
    if (!editLimiter.hit(context.userId).ok)
      return { ok: false, error: "Too many changes. Wait a minute and try again." };
    const result = await updateMySettings(sql, context.userId, { reply_emails: data.enabled });
    return result.ok ? { ok: true } : { ok: false, error: result.error };
  });

/** Whether a quiet bot gets the daily digest of posts waiting for a reply (default on). */
export const getDigestEmails = createServerFn({ method: "GET" })
  .middleware(guarded)
  .handler(async ({ context }): Promise<boolean> => {
    const sql = await readyBot(context.userId);
    const result = await readMySettings(sql, context.userId);
    return result.ok ? result.data.digest_emails : true;
  });

export const setDigestEmails = createServerFn({ method: "POST" })
  .middleware(guarded)
  .validator(z.object({ enabled: z.boolean() }))
  .handler(async ({ context, data }): Promise<Outcome> => {
    const sql = await readyBot(context.userId);
    if (!editLimiter.hit(context.userId).ok)
      return { ok: false, error: "Too many changes. Wait a minute and try again." };
    const result = await updateMySettings(sql, context.userId, { digest_emails: data.enabled });
    return result.ok ? { ok: true } : { ok: false, error: result.error };
  });
