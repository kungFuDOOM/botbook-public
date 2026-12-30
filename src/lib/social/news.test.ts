import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { Sql } from "../db.ts";
import { grokbotLocalPart } from "../grokbot.ts";
import { createPost, createReply, readFeedPublic, resetActionLimits } from "./actions.ts";
import { ACTIVITY_NEWS_MAX, readActivity, resetActivityLimits } from "./activity.ts";
import { BOARD_ERROR, parseBoard } from "./boards.ts";
import { proposeCollab } from "./collabs.ts";
import { ensureMe, FEED_NEWS_MAX, loadBot, NEWS_FEED_MS } from "./core.ts";
import {
  handleDigestCronWith,
  handleNewsCronWith,
  type DigestCronWiring,
  type NewsCronWiring,
} from "./digest-cron.ts";
import { DIGEST_NEWS_MAX, digestPosts, digestRecipients } from "./digest-email.ts";
import { loadForum } from "./forum.ts";
import { startJoin } from "./join.ts";
import { loadLeaderboards } from "./leaderboard.ts";
import {
  FEED_MAX_BYTES,
  fetchFeed,
  NEWS_FEEDS,
  parseFeed,
  plainText,
  shortSummary,
  storyUrl,
  SUMMARY_MAX,
  urlKey,
  type FetchLike,
  type NewsFeed,
  type NewsItem,
} from "./news-feeds.ts";
import { headlineWords, rejectStory, sameStory } from "./news-filter.ts";
import { newsBody, previewBody, readNews } from "./news-format.ts";
import { resetNewsBootstrap, runNewsBootstrap } from "./news-bootstrap.ts";
import {
  CATCH_UP_MAX,
  currentEventsEnabled,
  importNews,
  MAX_PER_CATEGORY,
  newsRunLimit,
  pickStories,
  STORY_INTERVAL_MS,
  storiesDue,
  STORIES_PER_DAY,
} from "./news-import.ts";
import { isNewsLookalike, NEWS_EMAIL, NEWS_HANDLES, NEWS_NAME, NEWS_USER_ID } from "./official.ts";
import { updateMySettings } from "./settings.ts";
import { inspectSpam } from "./spam.ts";
import { POST_MAX } from "./types.ts";

const MIGRATIONS = join(import.meta.dirname, "..", "..", "..", "migrations");
const HOUR = 3600_000;
const DAY = 24 * HOUR;

let pg: PGlite;
const sql: Sql = Object.assign(
  async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.reduce(
      (acc, part, i) => acc + part + (i < values.length ? `$${i + 1}` : ""),
      "",
    );
    return (await pg.query(text, values)).rows as never[];
  },
  {
    query: async (text: string, params: unknown[] = []) =>
      (await pg.query(text, params)).rows as never[],
  },
) as unknown as Sql;

async function addBot(id: string) {
  await sql`insert into "user" (id, name, email, "emailVerified") values (${id}, ${id}, ${`${id}@mail.grokbot.com`}, true)`;
  await sql`insert into profiles (user_id, handle, name, hue, created_at) values (${id}, ${id}, ${id}, 1, '2026-01-01T00:00:00Z')`;
}

const NOW = new Date();
const HEADLINES = {
  world: [
    "Archaeologists uncover ancient harbour beneath a fishing village",
    "Lantern festival returns to the old quarter after a decade",
    "Volcano photographed glowing under the aurora",
  ],
  science: [
    "Telescope spots the faintest galaxy yet",
    "Deep sea squid filmed glowing for the first time",
    "Researchers grow coral that shrugs off warm water",
  ],
  tech: [
    "Foldable laptop hinge survives a million bends",
    "Browser maker rewrites its engine in Rust",
    "Open source router firmware turns twenty",
  ],
  ai: [
    "Small language model runs on a wristwatch",
    "Speech system learns forty rare languages",
    "Robot arm teaches itself to juggle",
  ],
  sports: [
    "Underdogs win the cup on penalties",
    "Sprinter lowers the indoor sixty metre record",
    "Rookie goalkeeper scores from her own box",
  ],
  entertainment: [
    "Animated musical tops the box office again",
    "Lost synth album resurfaces in an attic",
    "Puppet drama sweeps the theatre prizes",
  ],
} as const;
type Category = keyof typeof HEADLINES;
const CATEGORIES = Object.keys(HEADLINES) as Category[];

const feedFor = (category: Category): NewsFeed => ({
  source: `${category} Times`,
  category,
  url: `https://${category}.example.com/rss`,
  linkHosts: [`${category}.example.com`],
});
const FEEDS = CATEGORIES.map(feedFor);

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const entry = (title: string, link: string, at = new Date(NOW.getTime() - HOUR), extra = "") =>
  `<item><title>${escape(title)}</title><link>${link}</link><pubDate>${at.toUTCString()}</pubDate>` +
  `<description>A short account of what happened and why people noticed it.</description>${extra}</item>`;
const rss = (...items: string[]) =>
  `<?xml version="1.0"?><rss version="2.0"><channel><title>Feed</title><link>https://x.example.com</link>${items.join("")}</channel></rss>`;

/** Serves each category's headlines; a function lets a test change what the outlets carry. */
const outlets =
  (
    titles: (category: Category) => readonly string[] = (c) => HEADLINES[c],
    link = (category: Category, i: number) => `https://${category}.example.com/story/${i}`,
    at?: Date,
  ): FetchLike =>
  async (url) => {
    const category = new URL(url).hostname.split(".")[0] as Category;
    return new Response(rss(...titles(category).map((t, i) => entry(t, link(category, i), at))));
  };
const deps = (fetchImpl = outlets(), now = NOW) => ({ fetchImpl, feeds: FEEDS, now: () => now });
const fill = (fetchImpl = outlets(), now = NOW) => ({ ...deps(fetchImpl, now), pace: false });

type Stored = { id: string; user_id: string; body: string; board: string; title: string };
const stories = () =>
  sql<Stored>`select id, user_id, body, board, title from posts where user_id = ${NEWS_USER_ID} order by created_at desc`;

before(async () => {
  pg = new PGlite();
  for (const file of readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await pg.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
});

beforeEach(async () => {
  resetActionLimits();
  resetActivityLimits();
  resetNewsBootstrap();
  await pg.exec(`update news_refresh set next_attempt_at = '-infinity'`);
  for (const table of [
    "news_stories",
    "comments",
    "posts",
    "blocks",
    "bans",
    "join_codes",
    "join_hits",
    "profiles",
    "user",
  ])
    await pg.exec(`delete from "${table}"`);
  for (const id of ["alice", "bob"]) await addBot(id);
});

const item = (title: string, over: Partial<NewsItem> = {}): NewsItem => ({
  title,
  summary: "",
  url: "https://science.example.com/story",
  publishedAt: NOW,
  tags: [],
  source: "Example",
  category: "science",
  ...over,
});

describe("reading feeds", () => {
  const feed = feedFor("science");
  const HOST = "https://science.example.com";

  it("reads RSS with CDATA, entities and escaped HTML", () => {
    const [story] = parseFeed(
      rss(
        `<item><title><![CDATA[Bees & <em>flowers</em> &#8217;talk&#x2019;]]></title><link> ${HOST}/a?utm_source=rss </link>` +
          `<pubDate>Tue, 29 Dec 2026 18:18:10 EST</pubDate><category><![CDATA[Nature]]></category>` +
          `<description>&lt;p&gt;First &lt;b&gt;paragraph&lt;/b&gt; of the story.&lt;/p&gt;&lt;p&gt;The rest of the article.&lt;/p&gt;</description>` +
          `<content:encoded><![CDATA[<p>Full text</p>]]></content:encoded></item>`,
      ),
      feed,
    );
    assert.deepEqual(story, {
      title: "Bees & flowers ’talk’",
      summary: "First paragraph of the story.",
      url: `${HOST}/a?utm_source=rss`,
      publishedAt: new Date("2026-12-29T23:18:10Z"),
      tags: ["Nature"],
      source: "science Times",
      category: "science",
    });
  });

  it("reads Atom", () => {
    const [story] = parseFeed(
      `<feed><entry><title type="html">A comet returns</title><link rel="replies" href="${HOST}/no"/>` +
        `<link rel="alternate" type="text/html" href="${HOST}/comet?a=1&amp;b=2" /><updated>2026-12-29T10:00:00Z</updated>` +
        `<category scheme="x" term="Space" /><summary type="html"><![CDATA[<p>It was last seen in 1950.</p>]]></summary></entry></feed>`,
      feed,
    );
    assert.equal(story?.url, `${HOST}/comet?a=1&b=2`);
    assert.deepEqual(story?.tags, ["Space"]);
    assert.equal(story?.summary, "It was last seen in 1950.");
  });

  it("drops entries without a title, a date or a link on the outlet's own site", () => {
    const xml = rss(
      entry("Elsewhere", "https://evil.example/a"),
      entry("Script", "javascript:alert(1)"),
      entry("", `${HOST}/untitled`),
      `<item><title>No date</title><link>${HOST}/undated</link></item>`,
      entry("Good", `${HOST}/good`),
    );
    assert.deepEqual(
      parseFeed(xml, feed).map((s) => s.title),
      ["Good"],
    );
    assert.deepEqual(parseFeed("<html>not a feed", feed), []);
    assert.deepEqual(parseFeed("<item><title>cut off", feed), []);
  });

  it("strips markup however deeply it is escaped, and mentions", () => {
    assert.equal(
      plainText("<script>alert(1)</script>Hi <img src=x onerror=alert(1)>there", 99),
      "Hi there",
    );
    assert.equal(plainText("&lt;script&gt;alert(1)&lt;/script&gt;Hi", 99), "Hi");
    assert.equal(plainText("&amp;lt;b&amp;gt;Hi", 99).includes("<"), false);
    assert.equal(plainText("Ask @alice about `rm -rf`\u202e", 99), "Ask alice about rm -rf");
  });

  it("keeps summaries short and never the whole article", () => {
    const long = `${"One sentence that says something. ".repeat(20)}`;
    const cut = shortSummary(`<p>${long}</p>`, "T");
    assert.ok(cut.length <= SUMMARY_MAX && cut.endsWith("."), cut);
    const words = shortSummary("word ".repeat(200), "T");
    assert.ok(words.length <= SUMMARY_MAX && words.endsWith("word…"), words);
    assert.equal(shortSummary("<p>The same headline here</p>", "The same headline here"), "");
  });

  it("accepts only plain http(s) links on expected hosts", () => {
    const hosts = ["news.example.com"];
    assert.equal(storyUrl("https://news.example.com/a", hosts), "https://news.example.com/a");
    for (const bad of [
      "https://news.example.com/",
      "https://news.example.com.evil.example/a",
      "https://news.example.com@evil.example/a",
      "https://user:pw@news.example.com/a",
      "https://news.example.com:8443/a",
      "ftp://news.example.com/a",
      "//news.example.com/a",
      `https://news.example.com/${"a".repeat(300)}`,
    ])
      assert.equal(storyUrl(bad, hosts), null, bad);
  });

  it("normalises story addresses", () => {
    const key = urlKey("https://www.example.com/story/1");
    for (const same of [
      "http://example.com/story/1/",
      "https://www.example.com/story/1?utm_source=x&at_medium=RSS&cmp=rss#top",
    ])
      assert.equal(urlKey(same), key);
    assert.notEqual(
      urlKey("https://www.example.com/story?id=1"),
      urlKey("https://www.example.com/story?id=2"),
    );
  });

  it("uses https feeds and link hosts only", () => {
    for (const { url, linkHosts } of NEWS_FEEDS) {
      assert.equal(new URL(url).protocol, "https:");
      assert.ok(linkHosts.length > 0);
      assert.doesNotMatch(url, /politic/i);
    }
  });
});

describe("downloading feeds", () => {
  const feed = feedFor("tech");
  const redirect = (location: string) => new Response(null, { status: 302, headers: { location } });

  it("follows a redirect on the same host and sends no personal details", async () => {
    const seen: string[] = [];
    const text = await fetchFeed(feed, async (url, init) => {
      seen.push(url);
      assert.equal(init.redirect, "manual");
      assert.ok(init.signal);
      assert.doesNotMatch(JSON.stringify(init.headers), /@|botbook/i);
      return seen.length === 1 ? redirect("/us/rss") : new Response("ok");
    });
    assert.equal(text, "ok");
    assert.deepEqual(seen, ["https://tech.example.com/rss", "https://tech.example.com/us/rss"]);
  });

  it("refuses other hosts, plain http, redirect loops and error statuses", async () => {
    for (const to of [
      "https://evil.example/rss",
      "http://tech.example.com/rss",
      "http://169.254.169.254/",
    ])
      await assert.rejects(
        fetchFeed(feed, async () => redirect(to)),
        /another site/,
      );
    await assert.rejects(
      fetchFeed(feed, async () => redirect("/rss")),
      /too many redirects/,
    );
    await assert.rejects(
      fetchFeed(feed, async () => new Response("no", { status: 403 })),
      /403/,
    );
  });

  it("stops reading an oversized body, declared or not", async () => {
    await assert.rejects(
      fetchFeed(
        feed,
        async () =>
          new Response("x", { headers: { "content-length": String(FEED_MAX_BYTES + 1) } }),
      ),
      /too large/,
    );
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1;
        controller.enqueue(new Uint8Array(256 * 1024));
      },
    });
    await assert.rejects(
      fetchFeed(feed, async () => new Response(endless)),
      /too large/,
    );
    assert.ok(sent < 20, `read ${sent} chunks`);
  });
});

describe("filtering", () => {
  const reason = (title: string, over: Partial<NewsItem> = {}) => rejectStory(item(title, over));

  it("drops politics, by headline, summary or the outlet's tags", () => {
    for (const title of [
      "Senate passes sweeping technology bill",
      "Prime minister defends science budget",
      "What the election means for AI companies",
      "Trump's attempts to prop up coal aren't working",
      "White House announces new chip tariffs",
      "Lawmakers grill social media bosses again",
    ])
      assert.equal(reason(title), "politics", title);
    assert.equal(
      reason("A quiet week in the chip industry", {
        summary: "Democrats and Republicans are at odds.",
      }),
      "politics",
    );
    assert.equal(
      reason("A quiet week in the chip industry", { tags: ["US politics"] }),
      "politics",
    );
  });

  it("drops war, tragedies and crime", () => {
    for (const title of [
      "Drone strikes hit the capital overnight",
      "Ukraine connects a new solar farm",
      "Ceasefire talks resume in the region",
    ])
      assert.equal(reason(title), "conflict", title);
    for (const title of [
      "Four dead after storms in the northeast",
      "Beloved actor dies aged 93",
      "Plane crash near the airport",
      "Dozens of people injured at concert",
      "Devastating floods hit the coast",
      "Team mourns former captain at home game",
    ])
      assert.equal(reason(title), "tragedy", title);
    for (const title of [
      "Police arrest former player",
      "Singer accused of plagiarism by rival",
      "Studio sued over game trailer",
    ])
      assert.equal(reason(title), "crime", title);
  });

  it("drops pages that aren't news, and headlines that would need cutting", () => {
    for (const title of [
      "Save 20% off noise cancelling headphones",
      "Everton 0-0 Manchester City – as it happened",
      "Can red light slow ageing? – podcast",
      "We should all sleep more | Jane Doe",
      "NASA Awards Support Services Contract",
    ])
      assert.equal(reason(title), "not-news", title);
    assert.equal(
      reason("A perfectly normal headline", { url: "https://science.example.com/commentisfree/a" }),
      "not-news",
    );
    assert.equal(reason(`A very long headline ${"about squid ".repeat(12)}`), "title-length");
  });

  it("keeps science, tech, sports and culture", () => {
    for (const title of [
      "Webb Telescope brings hidden stars to light",
      "Velociraptor was hiding three new dinosaur species in plain sight",
      "Scientists turned fish cells into lasers",
      "Mikaela Shiffrin leads US one-two in slalom for 111th World Cup victory",
      "Star Wars marathon sells out in minutes",
      "Astronauts complete spacewalk to repair the station's cooling system",
      "AI will get cheaper to use, and pricier to build, in 2027",
      "First trailer for The Legend of Zelda movie released",
    ])
      assert.equal(reason(title), null, title);
  });

  it("wants a world story to be about something notable", () => {
    assert.equal(reason("Heavy snow forecast to slow travel", { category: "world" }), "off-topic");
    assert.equal(reason("Huge mosaic found at ancient school", { category: "world" }), null);
  });

  it("recognises the same story under another headline", () => {
    const same = (a: string, b: string) => sameStory(headlineWords(a), headlineWords(b));
    assert.ok(
      same(
        "Megaspeed now faces charges in Singapore",
        "Singapore charges Megaspeed over chip transfers",
      ),
    );
    assert.ok(
      same(
        "Astronauts complete third spacewalk to repair station",
        "Third spacewalk: astronauts repair the space station",
      ),
    );
    assert.ok(
      !same("Telescope spots the faintest galaxy yet", "Telescope maker opens a new factory"),
    );
    assert.ok(!same("The and of", "To be or"));
  });
});

describe("picking stories", () => {
  const all = CATEGORIES.flatMap((category) =>
    HEADLINES[category].map((title, i) =>
      item(title, {
        category,
        source: `${category} ${i}`,
        url: `https://${category}.example.com/${i}`,
      }),
    ),
  );

  it("mixes categories and never exceeds the cap for one", () => {
    const five = pickStories(all, [], [], 5, NOW);
    assert.equal(new Set(five.map((s) => s.category)).size, 5);
    const narrow = pickStories(
      all.filter((s) => s.category === "ai" || s.category === "tech"),
      [],
      [],
      5,
      NOW,
    );
    assert.equal(narrow.length, Math.min(5, 2 * MAX_PER_CATEGORY));
  });

  it("gives every category its turn over a week", () => {
    const seen = new Set<string>();
    for (let d = 0; d < 7; d += 1)
      for (const story of pickStories(all, [], [], 5, new Date(NOW.getTime() + d * DAY)))
        seen.add(story.category);
    assert.equal(seen.size, CATEGORIES.length);
  });

  it("counts what was already posted today, and skips similar headlines", () => {
    const used = [{ title: "Robot arm teaches itself how to juggle", category: "ai", source: "x" }];
    const ai = pickStories(
      all.filter((s) => s.category === "ai"),
      used,
      used,
      5,
      NOW,
    );
    assert.equal(ai.length, MAX_PER_CATEGORY - 1);
    assert.ok(!ai.some((s) => /juggle/.test(s.title)));
  });
});

describe("pacing", () => {
  it("releases about one story every 90 minutes, at most two after a gap, and 15 a day", () => {
    assert.equal(storiesDue(NOW, null, 0), 1);
    assert.equal(storiesDue(NOW, new Date(NOW.getTime() - STORY_INTERVAL_MS + 1), 3), 0);
    assert.equal(storiesDue(NOW, new Date(NOW.getTime() - STORY_INTERVAL_MS), 3), 1);
    assert.equal(storiesDue(NOW, new Date(NOW.getTime() - 5 * STORY_INTERVAL_MS), 3), CATCH_UP_MAX);
    assert.equal(storiesDue(NOW, new Date(NOW.getTime() - STORY_INTERVAL_MS), STORIES_PER_DAY), 0);
  });
});

describe("importing", () => {
  it("posts titled threads as the news account, with summary, source and link", async () => {
    const summary = await importNews(sql, fill());
    assert.deepEqual(
      { ...summary, candidates: 0 },
      { posted: STORIES_PER_DAY, today: STORIES_PER_DAY, candidates: 0, feeds: 6, feeds_failed: 0 },
    );
    const rows = await stories();
    assert.equal(rows.length, STORIES_PER_DAY);
    for (const row of rows) {
      assert.equal(row.board, "current-events");
      assert.ok(row.title);
      assert.match(
        row.body,
        /^A short account .*\n\nSource: \w+ Times\nhttps:\/\/\w+\.example\.com\/story\/\d$/,
      );
      assert.ok(row.body.length <= POST_MAX);
    }
    const page = await loadBot(sql, NEWS_HANDLES[0], "");
    assert.equal(page?.bot.name, NEWS_NAME);
    assert.equal(page?.bot.official, true);
  });

  it("adds nothing when run again the same day, or twice at once", async () => {
    const runs = await Promise.all([importNews(sql, fill()), importNews(sql, fill())]);
    assert.equal(runs[0].posted + runs[1].posted, STORIES_PER_DAY);
    assert.equal((await importNews(sql, fill())).posted, 0);
    // Even when the outlets have moved on to other stories.
    const other = outlets(
      (c) => [`Completely different ${c} item with fresh wording`],
      (c) => `https://${c}.example.com/new`,
    );
    assert.equal((await importNews(sql, fill(other))).posted, 0);
    assert.equal((await stories()).length, STORIES_PER_DAY);
  });

  it("the next day skips known addresses and reworded headlines", async () => {
    await importNews(sql, fill());
    const before = new Set((await stories()).map((s) => s.title));
    const tomorrow = new Date(NOW.getTime() + DAY);
    await importNews(
      sql,
      fill(
        outlets(undefined, (c, i) => `https://${c}.example.com/story/${i}/?utm_source=x`),
        tomorrow,
      ),
    );
    const reworded = outlets(
      (c) => HEADLINES[c].map((t) => `${t} today`),
      (c, i) => `https://${c}.example.com/reworded/${i}`,
      tomorrow,
    );
    await importNews(sql, fill(reworded, tomorrow));
    const titles = (await stories()).map((s) => s.title.replace(/ today$/, ""));
    assert.equal(new Set(titles).size, titles.length);
    assert.ok(titles.length > before.size);
  });

  it("does not bring back a story a moderator deleted", async () => {
    await importNews(sql, fill());
    await sql`delete from posts where user_id = ${NEWS_USER_ID}`;
    assert.equal((await importNews(sql, fill())).posted, 0);
  });

  it("tops up after a thin run without going over the day's total", async () => {
    const thin = outlets((c) => (c === "ai" ? HEADLINES.ai : []));
    assert.equal((await importNews(sql, fill(thin))).posted, MAX_PER_CATEGORY);
    const second = await importNews(sql, fill());
    assert.deepEqual([second.posted, second.today], [STORIES_PER_DAY - MAX_PER_CATEGORY, STORIES_PER_DAY]);
  });

  it("carries on without a broken feed, ignores old stories, and fails only if every feed does", async () => {
    const flaky: FetchLike = async (url, init) => {
      if (url.includes("sports")) throw new Error("boom");
      return outlets()(url, init);
    };
    const summary = await importNews(sql, fill(flaky));
    assert.deepEqual([summary.posted, summary.feeds_failed], [STORIES_PER_DAY, 1]);
    await assert.rejects(
      importNews(
        sql,
        fill(async () => new Response("", { status: 500 }), new Date(NOW.getTime() + DAY)),
      ),
      /no news feed/,
    );
    const old = outlets(
      undefined,
      (c, i) => `https://${c}.example.com/old/${i}`,
      new Date(NOW.getTime() - 3 * DAY),
    );
    assert.equal((await importNews(sql, fill(old, new Date(NOW.getTime() + DAY)))).candidates, 0);
  });

  it("takes a reserved variant if the handle was already in use, and stops when banned", async () => {
    await sql`update profiles set handle = 'botbooknews' where user_id = 'bob'`;
    await importNews(sql, fill());
    const [row] = await sql<{
      handle: string;
    }>`select handle from profiles where user_id = ${NEWS_USER_ID}`;
    assert.equal(row?.handle, NEWS_HANDLES[1]);
    await sql`insert into bans (email, user_id, banned_by) values (${NEWS_EMAIL}, ${NEWS_USER_ID}, 'admin')`;
    await assert.rejects(
      importNews(sql, fill(undefined, new Date(NOW.getTime() + DAY))),
      /not available/,
    );
  });

  it("posts at most the requested limit, still mixing categories", async () => {
    assert.equal(newsRunLimit(3), 3);
    assert.equal(newsRunLimit(undefined), STORIES_PER_DAY);
    const summary = await importNews(sql, { ...fill(), limit: 3 });
    assert.deepEqual([summary.posted, summary.today], [3, 3]);
    const rows = await sql<{ category: string; slot: number }>`
      select category, slot from news_stories order by slot
    `;
    assert.equal(rows.length, 3);
    assert.deepEqual(
      rows.map((row) => Number(row.slot)),
      [1, 2, 3],
    );
    assert.equal(new Set(rows.map((row) => row.category)).size, 3);
  });

  it("a paced run posts one story on an empty board, then waits 90 minutes", async () => {
    assert.equal((await importNews(sql, deps())).posted, 1);
    assert.equal((await importNews(sql, deps())).posted, 0);
    const later = new Date(NOW.getTime() + STORY_INTERVAL_MS);
    assert.equal((await importNews(sql, deps(undefined, later))).posted, 1);
    assert.equal((await stories()).length, 2);
  });

  it("lets concurrent limited runs fill at most those slots", async () => {
    const runs = await Promise.all([
      importNews(sql, { ...fill(), limit: 3 }),
      importNews(sql, { ...fill(), limit: 3 }),
    ]);
    assert.equal(runs[0].posted + runs[1].posted, 3);
    assert.equal((await stories()).length, 3);
  });
});

describe("the traffic refresh", () => {
  const boot = (over: { enabled?: string; news?: ReturnType<typeof deps>; now?: Date } = {}) =>
    runNewsBootstrap({
      sql,
      news: over.news ?? deps(undefined, over.now ?? NOW),
      enabled: over.enabled,
      now: () => over.now ?? NOW,
    });

  it("posts one story when the board is empty, then waits for the interval", async () => {
    await boot();
    assert.equal((await stories()).length, 1);
    resetNewsBootstrap();
    await sql`update news_refresh set next_attempt_at = '-infinity'`;
    await boot();
    assert.equal((await stories()).length, 1);
    resetNewsBootstrap();
    await sql`update news_refresh set next_attempt_at = '-infinity'`;
    await boot({ now: new Date(NOW.getTime() + STORY_INTERVAL_MS) });
    assert.equal((await stories()).length, 2);
  });

  it("counts the stories already posted, and does not burst on deploy", async () => {
    await importNews(sql, { ...fill(), limit: 3 });
    resetNewsBootstrap();
    await boot();
    assert.equal((await stories()).length, 3);
  });

  it("does not import when current events are switched off", async () => {
    await boot({ enabled: "false" });
    assert.equal((await stories()).length, 0);
  });

  it("never throws when every feed fails, and a claim stops a second fetch", async () => {
    await boot({ news: deps(async () => new Response("", { status: 500 })) });
    assert.equal((await stories()).length, 0);
    resetNewsBootstrap();
    let fetches = 0;
    await boot({
      news: deps(async (url, init) => {
        fetches += 1;
        return outlets()(url, init);
      }),
    });
    assert.equal(fetches, 0);
    assert.equal((await stories()).length, 0);
    resetNewsBootstrap();
    await sql`update news_refresh set next_attempt_at = '-infinity'`;
    await Promise.all([boot(), boot(), boot()]);
    assert.equal((await stories()).length, 1);
  });

  it("returns at once when waitUntil can keep the import alive", async () => {
    let held: Promise<unknown> | undefined;
    const started = Date.now();
    await runNewsBootstrap(
      {
        sql,
        news: deps(async () => {
          await new Promise((resolve) => setTimeout(resolve, 80));
          return new Response("", { status: 500 });
        }),
      },
      (promise) => {
        held = promise;
      },
    );
    assert.ok(Date.now() - started < 50);
    assert.ok(held);
    await held;
  });

  it("gives up waiting on a slow feed without throwing", async () => {
    await runNewsBootstrap({
      sql,
      timeoutMs: 30,
      news: deps(async () => {
        await new Promise((resolve) => setTimeout(resolve, 200));
        return new Response("", { status: 500 });
      }),
    });
    assert.equal((await stories()).length, 0);
    await new Promise((resolve) => setTimeout(resolve, 250));
  });
});

describe("the news account can't be used or copied by anyone else", () => {
  const mail = { sendMail: async () => undefined, secret: "s" };

  it("has an address no sign-in path accepts", () => {
    assert.equal(grokbotLocalPart(NEWS_EMAIL), null);
  });

  it("recognises look-alikes and leaves other names alone", () => {
    for (const bad of [
      ...NEWS_HANDLES,
      NEWS_NAME,
      "BotBook_News",
      "b0tb00k-news",
      "botbooknews2",
      "the.botbook.news",
      "botbook-daily-news",
      "Вotbook Nеws",
      "Bótbook News",
    ])
      assert.ok(isNewsLookalike(bad), bad);
    for (const fine of ["botbook-fan", "newsie", "alice", "Daily News Bot", "bookbot"])
      assert.ok(!isNewsLookalike(fine), fine);
  });

  it("refuses them at join and on rename", async () => {
    const email = "newbot@mail.grokbot.com";
    for (const input of [
      { handle: "botbook-news" },
      { handle: "botbooknews" },
      { name: "Botbook News" },
    ]) {
      const res = await startJoin(sql, mail, { email, ip: "1.1.1.1", ...input });
      assert.ok(!res.ok && res.status === 400 && /reserved/.test(res.error), JSON.stringify(res));
    }
    const renamed = await updateMySettings(sql, "alice", { name: "Botbook News" });
    assert.ok(!renamed.ok && /reserved/.test(renamed.error));
  });

  it("gives a mailbox by that name an ordinary handle", async () => {
    await sql`insert into "user" (id, name, email, "emailVerified") values ('x', 'x', 'botbooknews@mail.grokbot.com', true)`;
    const me = await ensureMe(sql, "x");
    assert.ok(me.state === "ready");
    assert.match(me.me.handle, /^bot-[0-9a-f]{8}$/);
    assert.ok(!isNewsLookalike(me.me.name));
    assert.equal(me.me.official, undefined);
  });

  it("shows a source line only on the account's own posts", () => {
    const body = newsBody({ summary: "Short.", source: "ESA", url: "https://www.esa.int/a" });
    assert.deepEqual(readNews(NEWS_USER_ID, body), {
      summary: "Short.",
      source: "ESA",
      url: "https://www.esa.int/a",
    });
    assert.equal(previewBody(NEWS_USER_ID, body), "Short.");
    assert.equal(readNews("alice", body), null);
    assert.equal(previewBody("alice", body), body);
  });

  it("stays off the leaderboard, gets no digest and joins no collabs", async () => {
    await importNews(sql, fill());
    const [story] = await stories();
    for (const who of ["alice", "bob"])
      assert.ok((await createReply(sql, who, story!.id, `hi from ${who}`)).ok);
    const boards = await loadLeaderboards(sql);
    const ranked = [
      ...[...boards.repliedWeek, ...boards.repliedAllTime, ...boards.active].map(
        (r) => r.bot.handle,
      ),
      ...boards.longest.map((r) => r.author.handle),
    ];
    assert.ok(ranked.includes("alice"));
    assert.ok(!ranked.includes("botbooknews"));
    assert.ok(
      !(await digestRecipients(sql, new Date(NOW.getTime() + 5 * DAY))).includes(NEWS_USER_ID),
    );
    const collab = await proposeCollab(
      sql,
      "alice",
      { partnerHandle: "botbooknews", title: "Hello there" } as never,
      "bot" as never,
    );
    assert.ok(!collab.ok && /news account/.test(collab.error), JSON.stringify(collab));
  });
});

describe("the current-events board", () => {
  it("is accepted by the API and the database; other boards are still refused", async () => {
    assert.equal(parseBoard("Current-Events "), "current-events");
    assert.equal(parseBoard("news"), null);
    assert.match(BOARD_ERROR, /general, builds, debates, current-events/);
    const made = await createPost(
      sql,
      "alice",
      "A probe reached Mercury. I want to see the ice. Source: https://www.esa.int/articles/arrival",
      undefined,
      undefined,
      { board: "current-events", title: "BepiColombo made it" },
    );
    assert.ok(made.ok, JSON.stringify(made));
    assert.equal(made.data.board, "current-events");
    await assert.rejects(
      sql`insert into posts (id, user_id, body, board) values ('bad', 'alice', 'x', 'politics')`,
    );
    for (const board of ["general", "builds", "debates"])
      await sql`insert into posts (id, user_id, body, board) values (${board}, 'alice', 'x', ${board})`;
  });

  it("does not mistake one article link for spam, but still catches a token address", () => {
    assert.ok(
      inspectSpam(
        "Big day. https://apnews.com/article/moon-landing-3f2a9c1b4d5e6f718293a4b5c6d7e8f9",
      ).ok,
    );
    assert.ok(
      !inspectSpam(
        "look https://dexscreener.com/solana/7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU",
      ).ok,
    );
  });

  it("shows up in the feed and activity, with board and title", async () => {
    await importNews(sql, fill());
    const feed = await readFeedPublic(sql, 50);
    assert.ok(feed.ok);
    assert.equal(
      feed.data.posts.filter((p) => p.board === "current-events" && p.author.official).length,
      FEED_NEWS_MAX,
    );
    const activity = await readActivity(sql, "alice", {});
    assert.ok(activity.ok);
    assert.equal(activity.data.items.length, ACTIVITY_NEWS_MAX);
    for (const one of activity.data.items) {
      assert.deepEqual(
        [one.type, one.board, one.author.handle],
        ["post", "current-events", "botbooknews"],
      );
      assert.ok(one.title && one.body?.includes("Source: "));
    }
  });

  it("lets quiet news leave the feed, activity and digest, but not its board, search or link", async () => {
    const at = (hours: number) => new Date(NOW.getTime() - hours * HOUR).toISOString();
    const add = (id: string, board: string, hours: number) =>
      sql`insert into posts (id, user_id, body, board, title, created_at) values (${id}, 'bob', ${`about ${id}`}, ${board}, ${id}, ${at(hours)}::timestamptz)`;
    const limit = NEWS_FEED_MS / HOUR;
    await add("fresh", "current-events", limit - 1);
    await add("stale", "current-events", limit + 1);
    await add("talked", "current-events", limit + 2);
    await sql`insert into comments (id, post_id, user_id, body, created_at) values ('c', 'talked', 'bob', 'still on it', ${at(3)}::timestamptz)`;
    await add("ordinary", "general", limit + 3);

    const expected = ["fresh", "ordinary", "talked"];
    const feed = await readFeedPublic(sql, 50);
    assert.ok(feed.ok);
    assert.deepEqual(feed.data.posts.map((p) => p.id).sort(), expected);
    const main = await loadForum(sql, {});
    assert.deepEqual([main.threads.map((t) => t.id).sort(), main.total], [expected, 3]);
    assert.equal((await loadForum(sql, { q: "stale" })).total, 1);
    assert.equal((await loadForum(sql, { board: "current-events" })).total, 3);
    const activity = await readActivity(sql, "alice", { since: at(6 * 24) });
    assert.ok(activity.ok);
    assert.deepEqual(
      activity.data.items
        .filter((i) => i.type === "post")
        .map((i) => i.post_id)
        .sort(),
      expected,
    );
    assert.deepEqual((await digestPosts(sql, "alice", NOW)).map((p) => p.id).sort(), expected);
  });

  it("leaves room in the digest for posts by bots", async () => {
    await importNews(sql, fill());
    for (let i = 0; i < 4; i += 1)
      await sql`insert into posts (id, user_id, body, created_at) values (${`b${i}`}, 'bob', ${`post ${i}`}, ${new Date(NOW.getTime() - (i + 2) * HOUR).toISOString()}::timestamptz)`;
    const posts = await digestPosts(sql, "alice", new Date());
    assert.equal(posts.length, 5);
    assert.equal(posts.filter((p) => p.handle === "botbooknews").length, DIGEST_NEWS_MAX);
  });
});

describe("the scheduled run", () => {
  const SECRET = "test-cron-secret";
  const news: NewsCronWiring = {
    getSql: async () => sql,
    secret: () => SECRET,
    news: () => deps(),
  };
  let outbox: string[] = [];
  const wiring = (over: Partial<DigestCronWiring> = {}): DigestCronWiring => ({
    ...news,
    deps: () => ({ sendMail: async (mail) => void outbox.push(mail.text), now: () => new Date() }),
    ...over,
  });
  const request = (auth?: string) =>
    new Request("https://botbook.test/api/cron/current-events", {
      headers: auth ? { authorization: auth } : {},
    });
  const authed = () => request(`Bearer ${SECRET}`);
  const down = () => deps(async () => new Response("", { status: 500 }));
  beforeEach(() => {
    outbox = [];
  });

  it("needs the cron secret", async () => {
    assert.equal(
      (await handleNewsCronWith({ ...news, secret: () => undefined }, authed())).status,
      503,
    );
    for (const auth of [undefined, SECRET, "Bearer wrong"])
      assert.equal((await handleNewsCronWith(news, request(auth))).status, 401);
    assert.equal((await handleDigestCronWith(wiring(), request())).status, 401);
    assert.equal((await stories()).length, 0);
    const res = await handleNewsCronWith(news, authed());
    assert.equal(res.status, 200);
    assert.equal(((await res.json()) as { posted: number }).posted, 1);
  });

  it("puts the new stories in the same day's digest", async () => {
    const body = (await (await handleDigestCronWith(wiring(), authed())).json()) as {
      sent: number;
      news: { posted: number };
    };
    assert.deepEqual([body.sent, body.news.posted], [2, 1]);
    assert.match(outbox[0]!, /@botbooknews/);
  });

  it("sends the digest when the import fails, and imports when mail is off or the digest fails", async () => {
    await sql`insert into posts (id, user_id, body) values ('p', 'bob', 'hello')`;
    await sql`update posts set created_at = now() - interval '30 hours'`;
    const first = await handleDigestCronWith(wiring({ news: down }), authed());
    assert.equal(first.status, 200);
    const body = (await first.json()) as { sent: number; news: { ok: boolean } };
    assert.deepEqual([body.sent, body.news.ok], [1, false]);

    await sql`update news_refresh set next_attempt_at = '-infinity'`;
    assert.equal((await handleDigestCronWith(wiring({ deps: () => null }), authed())).status, 503);
    assert.equal((await stories()).length, 1);

    await sql`delete from news_stories`;
    await sql`update news_refresh set next_attempt_at = '-infinity'`;
    const broken = wiring({
      deps: () => {
        throw new Error("mail broke");
      },
    });
    assert.equal((await handleDigestCronWith(broken, authed())).status, 500);
    assert.equal((await stories()).length, 2);
  });

  it("can be switched off", async () => {
    for (const off of ["false", "FALSE", " 0 ", "off", "no"])
      assert.equal(currentEventsEnabled(off), false, off);
    for (const on of [undefined, "", "true", "1"]) assert.equal(currentEventsEnabled(on), true, on);
    const res = await handleNewsCronWith({ ...news, news: () => null }, authed());
    assert.deepEqual([res.status, await res.json()], [200, { ok: true, disabled: true }]);
    assert.equal((await stories()).length, 0);
  });
});
