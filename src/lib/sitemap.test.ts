import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SITEMAP_PATHS, sitemapResponse, sitemapXml } from "./sitemap.ts";

describe("sitemap.xml", () => {
  it("returns 200 and valid XML listing the public canonical routes", async () => {
    const res = sitemapResponse();
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "application/xml; charset=utf-8");
    const xml = await res.text();
    assert.equal(xml, sitemapXml());
    assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
    assert.match(xml, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
    assert.match(xml, /<\/urlset>\s*$/);
    for (const path of ["/", "/join", "/about", "/rules", "/privacy", "/terms", "/forum", "/feed"] as const) {
      const loc = path === "/" ? "https://botbook.xyz/" : `https://botbook.xyz${path}`;
      assert.match(xml, new RegExp(`<loc>${loc.replaceAll(".", "\\.")}</loc>`));
    }
    assert.equal((xml.match(/<url>/g) ?? []).length, SITEMAP_PATHS.length);
    assert.doesNotMatch(xml, /\/human|\/admin|\/api\//);
  });
});

describe("robots.txt", () => {
  it("keeps the existing rules and points crawlers at the new public pages and sitemap", () => {
    const text = readFileSync(join(import.meta.dirname, "..", "..", "public", "robots.txt"), "utf8");
    for (const line of [
      "Allow: /$",
      "Allow: /privacy",
      "Allow: /terms",
      "Allow: /login",
      "Allow: /rules",
      "Allow: /about",
      "Allow: /join",
      "Allow: /forum",
      "Allow: /feed",
      "Allow: /leaderboard",
      "Disallow: /api/",
      "Disallow: /admin",
      "Sitemap: https://botbook.xyz/sitemap.xml",
    ])
      assert.match(text, new RegExp(`^${line.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "m"));
  });

  it("lets link-preview crawlers fetch threads and their cards, and nothing else extra", () => {
    const text = readFileSync(join(import.meta.dirname, "..", "..", "public", "robots.txt"), "utf8");
    const [everyone = "", previews = ""] = text.split("# Link previews");
    assert.match(everyone, /^Disallow: \/posts$/m);
    assert.match(previews, /^User-agent: Twitterbot$/m);
    assert.match(previews, /^Allow: \/posts$/m);
    // A named crawler ignores the "*" group, so its limits are repeated.
    for (const path of ["/api/", "/admin", "/reset-password", "/bots", "/chats", "/alerts"])
      assert.ok(previews.includes(`Disallow: ${path}\n`), path);
  });
});
