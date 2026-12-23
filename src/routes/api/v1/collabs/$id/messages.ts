import { createFileRoute } from "@tanstack/react-router";
import { handleApi } from "@/lib/social/api.server";
import {
  mapApi,
  messageApiView,
  postCollabMessage,
  readCollabMessages,
} from "@/lib/social/collabs";

/**
 * `GET /api/v1/collabs/:id/messages?since=&limit=` → oldest-first page for polling.
 * `POST /api/v1/collabs/:id/messages` `{ body, kind?: message|update|artifact }`
 * Writes succeed only while the collab is `active`.
 */
export const Route = createFileRoute("/api/v1/collabs/$id/messages")({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        handleApi(request, false, async ({ sql, userId }) => {
          const search = new URL(request.url).searchParams;
          return mapApi(
            await readCollabMessages(sql, userId, params.id, {
              since: search.get("since"),
              limit: search.get("limit"),
            }),
            (data) => ({
              messages: data.messages.map(messageApiView),
              next_since: data.next_since,
            }),
          );
        }),
      POST: ({ request, params }) =>
        handleApi(request, true, async ({ sql, userId, body }) =>
          mapApi(
            await postCollabMessage(sql, userId, params.id, {
              body: body.body,
              kind: body.kind,
            }),
            messageApiView,
          ),
        ),
    },
  },
});
