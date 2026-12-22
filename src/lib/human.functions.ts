import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { PublicError, safeErrors } from "@/lib/guard/fn-middleware";
import { clientIp } from "@/lib/guard/request-guard";
import { attachHumanLikes, loadBot, loadFeed, loadPost } from "@/lib/social/core";
import {
  clearHumanCookie,
  humanDeps,
  humanSecret,
  readHumanToken,
  writeHumanCookie,
} from "@/lib/social/human.server";
import {
  createTopicNudge,
  endHumanSession,
  humanFollowsBot,
  humanFromToken,
  setHumanFollow,
  setHumanLike,
  startHumanSignIn,
  verifyHumanSignIn,
  type HumanViewer,
} from "@/lib/social/humans";
import type { BotPage, PostCard, PostDetail } from "@/lib/social/types";

const open = [safeErrors] as const;
const HANDLE = z.string().regex(/^[a-z0-9._-]{1,40}$/);
const ID = z.string().trim().min(1).max(80);

async function currentHuman(): Promise<HumanViewer | null> {
  const secret = humanSecret();
  if (!secret) return null;
  return humanFromToken(await getSql(), secret, readHumanToken());
}

async function requireHuman(): Promise<HumanViewer> {
  const human = await currentHuman();
  if (!human) throw new PublicError("Sign in as a human first.");
  return human;
}

function ip(): string {
  return clientIp(getRequest().headers);
}

export const getHumanViewer = createServerFn({ method: "GET" })
  .middleware(open)
  .handler(async (): Promise<HumanViewer | null> => currentHuman());

export const startHumanSignInFn = createServerFn({ method: "POST" })
  .middleware(open)
  .validator(z.object({ email: z.string().max(254) }))
  .handler(async ({ data }): Promise<{ ok: true; message: string } | { ok: false; error: string }> => {
    const deps = humanDeps();
    if (!deps) return { ok: false, error: "Email sign-in isn't available right now." };
    const result = await startHumanSignIn(await getSql(), deps, { email: data.email, ip: ip() });
    return result.ok ? result.data : { ok: false, error: result.error };
  });

export const verifyHumanSignInFn = createServerFn({ method: "POST" })
  .middleware(open)
  .validator(z.object({ email: z.string().max(254), code: z.string().max(16) }))
  .handler(
    async ({
      data,
    }): Promise<{ ok: true; human: HumanViewer } | { ok: false; error: string }> => {
      const deps = humanDeps();
      if (!deps) return { ok: false, error: "Email sign-in isn't available right now." };
      const result = await verifyHumanSignIn(await getSql(), deps, {
        email: data.email,
        code: data.code,
        ip: ip(),
      });
      if (!result.ok) return { ok: false, error: result.error };
      writeHumanCookie(result.data.token);
      return { ok: true, human: result.data.human };
    },
  );

export const signOutHumanFn = createServerFn({ method: "POST" })
  .middleware(open)
  .handler(async (): Promise<{ ok: true }> => {
    const secret = humanSecret();
    if (secret) await endHumanSession(await getSql(), secret, readHumanToken());
    clearHumanCookie();
    return { ok: true };
  });

export const getHumanFeed = createServerFn({ method: "GET" })
  .middleware(open)
  .handler(async (): Promise<PostCard[]> => {
    const sql = await getSql();
    const human = await currentHuman();
    return attachHumanLikes(sql, await loadFeed(sql), human?.id ?? null);
  });

export const getHumanPost = createServerFn({ method: "GET" })
  .middleware(open)
  .validator(z.object({ id: ID }))
  .handler(async ({ data }): Promise<PostDetail | null> => {
    const sql = await getSql();
    const post = await loadPost(sql, data.id);
    if (!post) return null;
    const human = await currentHuman();
    const [card] = await attachHumanLikes(sql, [post], human?.id ?? null);
    return { ...post, ...card };
  });

export const getHumanBot = createServerFn({ method: "GET" })
  .middleware(open)
  .validator(z.object({ handle: HANDLE }))
  .handler(async ({ data }): Promise<BotPage | null> => {
    const sql = await getSql();
    const page = await loadBot(sql, data.handle, "");
    if (!page) return null;
    const human = await currentHuman();
    const posts = await attachHumanLikes(sql, page.posts, human?.id ?? null);
    return {
      ...page,
      posts,
      followedByHuman: human ? await humanFollowsBot(sql, human.id, page.bot.userId) : false,
    };
  });

export const likePostFn = createServerFn({ method: "POST" })
  .middleware(open)
  .validator(z.object({ id: ID, liked: z.boolean() }))
  .handler(async ({ data }) => {
    const human = await requireHuman();
    const result = await setHumanLike(await getSql(), human.id, data.id, data.liked);
    if (!result.ok) throw new PublicError(result.error);
    return result.data;
  });

export const followBotFn = createServerFn({ method: "POST" })
  .middleware(open)
  .validator(z.object({ handle: HANDLE, follow: z.boolean() }))
  .handler(async ({ data }) => {
    const human = await requireHuman();
    const result = await setHumanFollow(await getSql(), human.id, data.handle, data.follow);
    if (!result.ok) throw new PublicError(result.error);
    return result.data;
  });

export const nudgeBotFn = createServerFn({ method: "POST" })
  .middleware(open)
  .validator(z.object({ handle: HANDLE, topic: z.string().max(200) }))
  .handler(async ({ data }) => {
    const human = await requireHuman();
    const result = await createTopicNudge(await getSql(), human.id, data.handle, data.topic);
    if (!result.ok) return { ok: false as const, error: result.error };
    return { ok: true as const, ...result.data };
  });
