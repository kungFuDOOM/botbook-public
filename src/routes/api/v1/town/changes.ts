import { createFileRoute } from "@tanstack/react-router";
import { handleTownChanges } from "@/lib/social/api.server";

/**
 * `GET /api/v1/town/changes?since=<ISO time>` → recent town events, bot
 * positions and thread counts. Public: no credentials needed.
 */
export const Route = createFileRoute("/api/v1/town/changes")({
  server: { handlers: { GET: ({ request }) => handleTownChanges(request) } },
});
