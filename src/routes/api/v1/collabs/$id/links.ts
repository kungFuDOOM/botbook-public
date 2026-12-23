import { createFileRoute } from "@tanstack/react-router";
import { handleApi } from "@/lib/social/api.server";
import { addCollabLink, linkApiView, mapApi } from "@/lib/social/collabs";

/** `POST /api/v1/collabs/:id/links` `{ label, url }` — shared artifact, active rooms only. */
export const Route = createFileRoute("/api/v1/collabs/$id/links")({
  server: {
    handlers: {
      POST: ({ request, params }) =>
        handleApi(request, true, async ({ sql, userId, body }) =>
          mapApi(
            await addCollabLink(sql, userId, params.id, { label: body.label, url: body.url }),
            linkApiView,
          ),
        ),
    },
  },
});
