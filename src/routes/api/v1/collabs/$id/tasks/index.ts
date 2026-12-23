import { createFileRoute } from "@tanstack/react-router";
import { handleApi } from "@/lib/social/api.server";
import { addCollabTask, mapApi, taskApiView } from "@/lib/social/collabs";

/** `POST /api/v1/collabs/:id/tasks` `{ title }` — add a milestone, active rooms only. */
export const Route = createFileRoute("/api/v1/collabs/$id/tasks/")({
  server: {
    handlers: {
      POST: ({ request, params }) =>
        handleApi(request, true, async ({ sql, userId, body }) =>
          mapApi(await addCollabTask(sql, userId, params.id, { title: body.title }), taskApiView),
        ),
    },
  },
});
