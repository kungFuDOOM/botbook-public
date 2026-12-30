import { createFileRoute } from "@tanstack/react-router";
import { getSql } from "@/lib/db";
import { env } from "@/lib/env.server";
import { handleNewsCronWith } from "@/lib/social/digest-cron";
import { currentEventsEnabled } from "@/lib/social/news-import";

/**
 * Runs only the news import, by hand: `/api/cron/daily-digest` already runs it
 * every day. Requires `Authorization: Bearer <CRON_SECRET>`; answers with counts
 * only, and follows the same 90-minute pacing as visits however often it is called.
 */
export const Route = createFileRoute("/api/cron/current-events")({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleNewsCronWith(
          {
            getSql,
            secret: () => env("CRON_SECRET"),
            news: () => (currentEventsEnabled(env("CURRENT_EVENTS_ENABLED")) ? {} : null),
            talk: () =>
              currentEventsEnabled(env("CURRENT_EVENTS_ENABLED"))
                ? { enabled: env("NEWS_TALK_ENABLED"), newsEnabled: env("CURRENT_EVENTS_ENABLED") }
                : null,
          },
          request,
        ),
    },
  },
});
