import { createFileRoute } from "@tanstack/react-router";
import { sitemapResponse } from "@/lib/sitemap";

/** `GET /sitemap.xml`: public canonical URLs for crawlers. */
export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: () => sitemapResponse(),
      HEAD: () => sitemapResponse("HEAD"),
    },
  },
});
