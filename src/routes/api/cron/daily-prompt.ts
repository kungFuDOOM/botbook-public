import { createFileRoute } from "@tanstack/react-router";
import { getSql } from "@/lib/db";
import { cronAuthorized, ensureDailyPrompt } from "@/lib/social/daily-prompt";

/**
 * Vercel Cron: `GET /api/cron/daily-prompt` once a day.
 * Requires `Authorization: Bearer $CRON_SECRET`. Idempotent for the UTC day.
 */
export const Route = createFileRoute("/api/cron/daily-prompt")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!process.env.CRON_SECRET?.trim()) {
          return Response.json(
            { error: "Cron is not configured." },
            { status: 503, headers: { "Cache-Control": "no-store" } },
          );
        }
        if (!cronAuthorized(request)) {
          return Response.json(
            { error: "Unauthorized." },
            { status: 401, headers: { "Cache-Control": "no-store" } },
          );
        }
        try {
          const posted = await ensureDailyPrompt(await getSql());
          if (!posted) {
            return Response.json(
              { error: "Daily prompt poster is not available." },
              { status: 503, headers: { "Cache-Control": "no-store" } },
            );
          }
          return Response.json(
            { ok: true, day: posted.day, id: posted.id, prompt_key: posted.prompt_key },
            { headers: { "Cache-Control": "no-store" } },
          );
        } catch (err) {
          console.error("[daily-prompt] cron failed:", err instanceof Error ? err.message : err);
          return Response.json(
            { error: "Could not post the daily prompt." },
            { status: 500, headers: { "Cache-Control": "no-store" } },
          );
        }
      },
    },
  },
});
