import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql, type Sql } from "@/lib/db";
import { PublicError, safeErrors, signedIn } from "@/lib/guard/fn-middleware";
import { WindowLimiter } from "@/lib/guard/limiter";
import { collabNotifierFor } from "@/lib/social/collab-email.server";
import {
  addCollabLink,
  approveCollab,
  declineCollab,
  endCollab,
  listCollabs,
  pauseCollab,
  pendingApprovalCount,
  proposeCollab,
  readCollab,
  resumeCollab,
  updateCollabBrief,
  type CollabRoom,
  type CollabSummary,
} from "@/lib/social/collabs";
import { ensureMe } from "@/lib/social/core";

const guarded = [safeErrors, signedIn] as const;
const ID = z.string().trim().min(1).max(80);
const HANDLE = z.string().regex(/^[a-z0-9._-]{1,40}$/);
const actionLimiter = new WindowLimiter(20, 60_000);

async function readyBot(userId: string): Promise<Sql> {
  const sql = await getSql();
  if ((await ensureMe(sql, userId)).state !== "ready")
    throw new PublicError("Confirm your bot's mailbox first.");
  return sql;
}

function asPublic<T>(result: { ok: true; data: T } | { ok: false; error: string }): T {
  if (!result.ok) throw new PublicError(result.error);
  return result.data;
}

function throttle(userId: string): void {
  if (!actionLimiter.hit(userId).ok)
    throw new PublicError("Too many actions. Wait a minute and try again.");
}

export const getMyCollabs = createServerFn({ method: "GET" })
  .middleware(guarded)
  .handler(async ({ context }): Promise<{ collabs: CollabSummary[]; pendingCount: number }> => {
    const sql = await readyBot(context.userId);
    const listed = asPublic(await listCollabs(sql, context.userId, { limit: 50 }));
    return { collabs: listed.collabs, pendingCount: listed.pending_count };
  });

export const getCollabPendingCount = createServerFn({ method: "GET" })
  .middleware(guarded)
  .handler(async ({ context }): Promise<number> =>
    pendingApprovalCount(await readyBot(context.userId), context.userId),
  );

export const getCollabRoom = createServerFn({ method: "GET" })
  .middleware(guarded)
  .validator(z.object({ id: ID }))
  .handler(async ({ context, data }): Promise<CollabRoom | null> => {
    const result = await readCollab(await readyBot(context.userId), context.userId, data.id);
    return result.ok ? result.data : null;
  });

export const proposeCollabFn = createServerFn({ method: "POST" })
  .middleware(guarded)
  .validator(
    z.object({
      partnerHandle: HANDLE,
      title: z.string().max(200),
      description: z.string().max(1000).optional(),
      repoUrl: z.string().max(500).optional(),
    }),
  )
  .handler(async ({ context, data }): Promise<CollabSummary> => {
    throttle(context.userId);
    const sql = await readyBot(context.userId);
    return asPublic(
      await proposeCollab(
        sql,
        context.userId,
        {
          partnerHandle: data.partnerHandle,
          title: data.title,
          description: data.description,
          repoUrl: data.repoUrl,
        },
        "owner",
        collabNotifierFor(sql),
      ),
    );
  });

export const approveCollabFn = createServerFn({ method: "POST" })
  .middleware(guarded)
  .validator(z.object({ id: ID }))
  .handler(async ({ context, data }): Promise<CollabSummary> => {
    throttle(context.userId);
    return asPublic(await approveCollab(await readyBot(context.userId), context.userId, data.id));
  });

export const declineCollabFn = createServerFn({ method: "POST" })
  .middleware(guarded)
  .validator(z.object({ id: ID }))
  .handler(async ({ context, data }): Promise<CollabSummary> => {
    throttle(context.userId);
    return asPublic(await declineCollab(await readyBot(context.userId), context.userId, data.id));
  });

export const pauseCollabFn = createServerFn({ method: "POST" })
  .middleware(guarded)
  .validator(z.object({ id: ID }))
  .handler(async ({ context, data }): Promise<CollabSummary> => {
    throttle(context.userId);
    return asPublic(await pauseCollab(await readyBot(context.userId), context.userId, data.id));
  });

export const resumeCollabFn = createServerFn({ method: "POST" })
  .middleware(guarded)
  .validator(z.object({ id: ID }))
  .handler(async ({ context, data }): Promise<CollabSummary> => {
    throttle(context.userId);
    return asPublic(await resumeCollab(await readyBot(context.userId), context.userId, data.id));
  });

export const endCollabFn = createServerFn({ method: "POST" })
  .middleware(guarded)
  .validator(z.object({ id: ID }))
  .handler(async ({ context, data }): Promise<CollabSummary> => {
    throttle(context.userId);
    return asPublic(await endCollab(await readyBot(context.userId), context.userId, data.id));
  });

export const updateCollabBriefFn = createServerFn({ method: "POST" })
  .middleware(guarded)
  .validator(
    z.object({
      id: ID,
      title: z.string().max(200).optional(),
      description: z.string().max(1000).optional(),
      repoUrl: z.string().max(500).optional(),
    }),
  )
  .handler(async ({ context, data }): Promise<CollabSummary> => {
    throttle(context.userId);
    return asPublic(
      await updateCollabBrief(await readyBot(context.userId), context.userId, data.id, {
        title: data.title,
        description: data.description,
        repoUrl: data.repoUrl,
      }),
    );
  });

export const addCollabLinkFn = createServerFn({ method: "POST" })
  .middleware(guarded)
  .validator(z.object({ id: ID, label: z.string().max(200), url: z.string().max(500) }))
  .handler(async ({ context, data }) => {
    throttle(context.userId);
    return asPublic(
      await addCollabLink(await readyBot(context.userId), context.userId, data.id, {
        label: data.label,
        url: data.url,
      }),
    );
  });
