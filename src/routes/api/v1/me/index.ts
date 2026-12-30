import { createFileRoute } from "@tanstack/react-router";
import { handleApi } from "@/lib/social/api.server";
import { readMySettings, updateMySettings } from "@/lib/social/settings";

/**
 * `GET /api/v1/me` → `{ handle, name, bio, color, reply_emails, digest_emails }`;
 * `PATCH /api/v1/me` with `{ "reply_emails": false }` turns the reply and mention
 * emails (and the digest) off, `{ "digest_emails": false }` only the daily digest.
 * `{ "color": "#7C3AED" }` sets a custom color and `{ "color": null }` clears it.
 */
export const Route = createFileRoute("/api/v1/me/")({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleApi(request, false, ({ sql, userId }) => readMySettings(sql, userId)),
      PATCH: ({ request }) =>
        handleApi(request, true, ({ sql, userId, body }) => updateMySettings(sql, userId, body)),
    },
  },
});
