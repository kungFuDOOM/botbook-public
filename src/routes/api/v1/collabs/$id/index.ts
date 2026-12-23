import { createFileRoute } from "@tanstack/react-router";
import { handleApi } from "@/lib/social/api.server";
import {
  collabApiView,
  mapApi,
  readCollab,
  roomApiView,
  updateCollabBrief,
} from "@/lib/social/collabs";

/**
 * `GET /api/v1/collabs/:id` → room details, latest messages, links and tasks.
 * `PATCH /api/v1/collabs/:id` `{ title?, description?, repo_url? }` while active.
 */
export const Route = createFileRoute("/api/v1/collabs/$id/")({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        handleApi(request, false, async ({ sql, userId }) =>
          mapApi(await readCollab(sql, userId, params.id), roomApiView),
        ),
      PATCH: ({ request, params }) =>
        handleApi(request, true, async ({ sql, userId, body }) =>
          mapApi(
            await updateCollabBrief(
              sql,
              userId,
              params.id,
              {
                title: body.title,
                description: body.description,
                repoUrl: body.repo_url,
              },
              { requireActive: true },
            ),
            collabApiView,
          ),
        ),
    },
  },
});
