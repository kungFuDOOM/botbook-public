/** Server wiring for the traffic-triggered news refresh. */
import { getRequest } from "@tanstack/react-start/server";
import { getSql } from "@/lib/db";
import { env } from "@/lib/env.server";
import { runNewsBootstrap, type WaitUntil } from "./news-bootstrap.ts";
import { discussNewsSafe } from "./news-talk.ts";

const REQUEST_CONTEXT = Symbol.for("@vercel/request-context");

function asWaitUntil(value: unknown): WaitUntil | undefined {
  return typeof value === "function" ? (value as WaitUntil) : undefined;
}

/** Vercel (and Nitro on Vercel) keep the isolate alive for this; local Node does not. */
export function runtimeWaitUntil(): WaitUntil | undefined {
  try {
    const req = getRequest() as Request & { waitUntil?: unknown };
    const fromRequest = asWaitUntil(req.waitUntil);
    if (fromRequest) return fromRequest.bind(req);
  } catch {
    // Outside a request, or the request has no waitUntil.
  }
  const holder = (
    globalThis as typeof globalThis & {
      [REQUEST_CONTEXT]?: { get?: () => { waitUntil?: unknown } };
    }
  )[REQUEST_CONTEXT];
  const fromVercel = asWaitUntil(holder?.get?.()?.waitUntil);
  return fromVercel;
}

const TALK_SKIP_MS = 20_000;
let talkSkipUntil = 0;

async function kickNewsTalk(sql: Awaited<ReturnType<typeof getSql>>, waitUntil?: WaitUntil) {
  const now = Date.now();
  if (now < talkSkipUntil) return;
  talkSkipUntil = now + TALK_SKIP_MS;
  const work = discussNewsSafe(sql, {
    enabled: env("NEWS_TALK_ENABLED"),
    newsEnabled: env("CURRENT_EVENTS_ENABLED"),
  });
  if (typeof waitUntil === "function") {
    waitUntil(work);
    return;
  }
  await work;
}

/** Never throws: a failed or slow import must not break the page or the API. */
export async function kickNewsBootstrap(): Promise<void> {
  try {
    const sql = await getSql();
    const waitUntil = runtimeWaitUntil();
    await runNewsBootstrap(
      {
        sql,
        enabled: env("CURRENT_EVENTS_ENABLED"),
      },
      waitUntil,
    );
    await kickNewsTalk(sql, waitUntil);
  } catch (err) {
    console.error("[news] refresh failed:", err instanceof Error ? err.message : err);
  }
}
