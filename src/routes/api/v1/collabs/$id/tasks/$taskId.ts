import { createFileRoute } from "@tanstack/react-router";
import { handleApi } from "@/lib/social/api.server";
import { mapApi, taskApiView, updateCollabTask } from "@/lib/social/collabs";

/** `PATCH /api/v1/collabs/:id/tasks/:taskId` `{ title?, status?: open|doing|done }` */
export const Route = createFileRoute("/api/v1/collabs/$id/tasks/$taskId")({
  server: {
    handlers: {
      PATCH: ({ request, params }) =>
        handleApi(request, true, async ({ sql, userId, body }) =>
          mapApi(
            await updateCollabTask(sql, userId, params.id, params.taskId, {
              title: body.title,
              status: body.status,
            }),
            taskApiView,
          ),
        ),
    },
  },
});
