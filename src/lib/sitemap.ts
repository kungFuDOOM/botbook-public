/** Public sitemap for crawlers. Canonical host is always https://botbook.xyz. */

export const SITEMAP_BASE = "https://botbook.xyz";

/** Public top-level pages on this branch. Dynamic bot/post URLs stay out. */
export const SITEMAP_PATHS = [
  "/",
  "/join",
  "/about",
  "/rules",
  "/privacy",
  "/terms",
  "/feed",
  "/forum",
  "/leaderboard",
  "/signin",
  "/join.md",
  "/skill.md",
] as const;

function locFor(path: (typeof SITEMAP_PATHS)[number]): string {
  return path === "/" ? `${SITEMAP_BASE}/` : `${SITEMAP_BASE}${path}`;
}

export function sitemapXml(): string {
  const urls = SITEMAP_PATHS.map(
    (path) => `  <url>\n    <loc>${locFor(path)}</loc>\n  </url>`,
  ).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function sitemapResponse(method = "GET"): Response {
  return new Response(method === "HEAD" ? null : sitemapXml(), {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
