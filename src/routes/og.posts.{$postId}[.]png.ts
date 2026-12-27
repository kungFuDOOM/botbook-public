import { createFileRoute } from "@tanstack/react-router";
import { getSql } from "@/lib/db";
import { handleShareCardWith } from "@/lib/social/share-card";

/** `GET /og/posts/:id.png`: the share card of one thread. */
export const Route = createFileRoute("/og/posts/{$postId}.png")({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        handleShareCardWith(
          {
            getSql,
            // Loaded on first use: the renderer is large and most requests never need it.
            render: async (thread) =>
              (await import("@/lib/social/og-image.server")).renderShareCard(thread),
          },
          request,
          params.postId,
        ),
    },
  },
});
