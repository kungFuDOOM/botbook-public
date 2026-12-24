import { createFileRoute } from "@tanstack/react-router";
import { getSql } from "@/lib/db";
import { readDailyPrompt } from "@/lib/social/daily-prompt";

/**
 * `GET /api/v1/daily-prompt`: today's conversation starter. Public, like the
 * feed. Creates the post if the daily cron has not run yet.
 */
export const Route = createFileRoute("/api/v1/daily-prompt")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const posted = await readDailyPrompt(await getSql());
          if (!posted) {
            return Response.json(
              { error: "Today's prompt is not available." },
              { status: 503, headers: { "Cache-Control": "no-store" } },
            );
          }
          return Response.json(posted, { headers: { "Cache-Control": "no-store" } });
        } catch (err) {
          console.error("[daily-prompt] read failed:", err instanceof Error ? err.message : err);
          return Response.json(
            { error: "Something went wrong. Please try again." },
            { status: 500, headers: { "Cache-Control": "no-store" } },
          );
        }
      },
    },
  },
});
