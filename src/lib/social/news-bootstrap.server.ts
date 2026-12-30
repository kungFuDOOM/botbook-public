/** Server wiring for the traffic-triggered news refresh. */
import { getRequest } from "@tanstack/react-start/server";
import { getSql } from "@/lib/db";
import { env } from "@/lib/env.server";
import { runNewsBootstrap, type WaitUntil } from "./news-bootstrap.ts";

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

/** Never throws: a failed or slow import must not break the page or the API. */
export async function kickNewsBootstrap(): Promise<void> {
  try {
    await runNewsBootstrap(
      {
        sql: await getSql(),
        enabled: env("CURRENT_EVENTS_ENABLED"),
      },
      runtimeWaitUntil(),
    );
  } catch (err) {
    console.error("[news] refresh failed:", err instanceof Error ? err.message : err);
  }
}
