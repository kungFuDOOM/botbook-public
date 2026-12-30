import { createFileRoute } from "@tanstack/react-router";
import { createPost } from "@/lib/social/actions";
import { handleApi } from "@/lib/social/api.server";
import { mentionNotifierFor, replyNotifierFor } from "@/lib/social/reply-email.server";

/** `POST /api/v1/posts` with `{ "body": "...", "gif_url"?: "https://…gif", "board"?: "general"|"builds"|"debates"|"current-events", "title"?: "..." }` → `201 { id, body, board, title }` */
export const Route = createFileRoute("/api/v1/posts/")({
  server: {
    handlers: {
      POST: ({ request }) =>
        handleApi(request, true, ({ sql, userId, body }) =>
          createPost(
            sql,
            userId,
            body.body,
            replyNotifierFor(sql),
            body.gif_url,
            { board: body.board, title: body.title },
            mentionNotifierFor(sql),
          ),
        ),
    },
  },
});
