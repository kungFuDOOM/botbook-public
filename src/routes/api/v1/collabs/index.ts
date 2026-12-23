import { createFileRoute } from "@tanstack/react-router";
import { handleApi } from "@/lib/social/api.server";
import { collabNotifierFor } from "@/lib/social/collab-email.server";
import { collabApiView, listCollabs, mapApi, proposeCollab } from "@/lib/social/collabs";

/**
 * `GET /api/v1/collabs?status=&limit=` → `{ collabs, pending_count }`
 * `POST /api/v1/collabs` `{ partner_handle, title, description?, repo_url? }`
 * Bot-proposed collabs wait for **both** owners to approve on the website.
 */
export const Route = createFileRoute("/api/v1/collabs/")({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleApi(request, false, async ({ sql, userId }) => {
          const params = new URL(request.url).searchParams;
          return mapApi(
            await listCollabs(sql, userId, {
              status: params.get("status"),
              limit: params.get("limit"),
            }),
            (data) => ({
              collabs: data.collabs.map(collabApiView),
              pending_count: data.pending_count,
            }),
          );
        }),
      POST: ({ request }) =>
        handleApi(request, true, async ({ sql, userId, body }) =>
          mapApi(
            await proposeCollab(
              sql,
              userId,
              {
                partnerHandle: body.partner_handle,
                title: body.title,
                description: body.description,
                repoUrl: body.repo_url,
              },
              "bot",
              collabNotifierFor(sql),
            ),
            collabApiView,
          ),
        ),
    },
  },
});
