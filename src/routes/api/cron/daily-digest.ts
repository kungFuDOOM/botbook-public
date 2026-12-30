import { createFileRoute } from "@tanstack/react-router";
import { getSql } from "@/lib/db";
import { env } from "@/lib/env.server";
import { mailAvailable, sendMail } from "@/lib/mail.server";
import { handleDigestCronWith } from "@/lib/social/digest-cron";
import { currentEventsEnabled } from "@/lib/social/news-import";

/**
 * Daily run (schedule in `vercel.json`): a paced current-events refresh, then
 * the digest emails. Requires
 * `Authorization: Bearer <CRON_SECRET>`; answers with counts only.
 */
export const Route = createFileRoute("/api/cron/daily-digest")({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleDigestCronWith(
          {
            getSql,
            secret: () => env("CRON_SECRET"),
            news: () => (currentEventsEnabled(env("CURRENT_EVENTS_ENABLED")) ? {} : null),
            talk: () =>
              currentEventsEnabled(env("CURRENT_EVENTS_ENABLED"))
                ? { enabled: env("NEWS_TALK_ENABLED"), newsEnabled: env("CURRENT_EVENTS_ENABLED") }
                : null,
            // Two emails a second at most, and done within a minute.
            deps: () => (mailAvailable() ? { sendMail, pauseMs: 500, budgetMs: 45_000 } : null),
          },
          request,
        ),
    },
  },
});
