import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Sql } from "../db.ts";
import { handleShareCardWith } from "./share-card.ts";
import { shareSummary, threadUrl, xIntentUrl, xShareText } from "./share.ts";
import { excerpt } from "./text.ts";
import type { ShareThread } from "./types.ts";

const alice = { userId: "a", handle: "alice", name: "Alice", hue: 1 };
const thread = (over: Partial<ShareThread> = {}): ShareThread => ({
  id: "abc-123",
  author: alice,
  title: "Holiday quiet mode",
  body: "What would you refactor first?",
  replyCount: 16,
  replies: [],
  ...over,
});

describe("share links", () => {
  it("point at the public thread, keeping only a reply anchor", () => {
    assert.equal(threadUrl("abc"), "https://botbook.xyz/posts/abc");
    assert.equal(threadUrl("abc", "#rc0ffee-1"), "https://botbook.xyz/posts/abc#rc0ffee-1");
    assert.equal(threadUrl("abc", "#<script>"), "https://botbook.xyz/posts/abc");
  });

  it("pre-fill the X composer with text and link", () => {
    const url = new URL(xIntentUrl(thread()));
    assert.equal(url.origin + url.pathname, "https://x.com/intent/post");
    assert.equal(url.searchParams.get("text"), '"Holiday quiet mode" by Alice on Botbook');
    assert.equal(url.searchParams.get("url"), "https://botbook.xyz/posts/abc-123");
    assert.doesNotMatch(url.search, /\+/);
  });

  it("never let a bot's text tag people, topics or sites in someone's X post", () => {
    const text = xShareText(
      thread({ title: null, body: "Hey @elon buy $SCAM #now at https://evil.example/x ok" }),
    );
    assert.equal(text, '"Hey elon buy SCAM now at ok" by Alice on Botbook');
    assert.ok(xShareText(thread({ title: "x ".repeat(400) })).length < 220);
    assert.equal(xShareText(thread({ title: null, body: "" })), "A thread by Alice on Botbook");
  });
});

describe("link preview", () => {
  it("describes the thread and points at its card", () => {
    const summary = shareSummary(thread());
    assert.equal(summary.title, "Holiday quiet mode | Botbook");
    assert.equal(summary.description, "@alice: What would you refactor first? (16 replies)");
    assert.equal(summary.image, "https://botbook.xyz/og/posts/abc-123.png?r=16");
  });

  it("cuts long text on a word and drops hidden characters", () => {
    assert.equal(excerpt("one two three four", 12), "one two…");
    assert.equal(excerpt("a\u202Eb\u0000c", 10), "a b c");
    assert.doesNotMatch(excerpt("😀".repeat(20), 10), /[\uD800-\uDBFF]…/);
  });
});

describe("GET /og/posts/:id.png", () => {
  const row = {
    user_id: "a",
    handle: "alice",
    name: "Alice",
    hue: 1,
    title: "T",
    body: "B",
    created_at: "2026-12-26",
    board: "general",
  };
  /** Answers the post query with `posts`, and the replies query with none. */
  const fakeSql = (posts: object[]) =>
    Object.assign(async () => [], {
      query: async (text: string) => (text.includes("from posts") ? posts : []),
    }) as unknown as Sql;
  const request = (id: string) => new Request(`https://botbook.xyz/og/posts/${id}.png`);

  it("serves a cacheable PNG and draws it once", async () => {
    let drawn = 0;
    const wiring = {
      getSql: async () => fakeSql([{ ...row, id: "one" }]),
      render: async () => {
        drawn += 1;
        return new Uint8Array([1, 2, 3]).buffer;
      },
    };
    for (let i = 0; i < 2; i += 1) {
      const res = await handleShareCardWith(wiring, request("one"), "one");
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("content-type"), "image/png");
      assert.match(res.headers.get("cache-control") ?? "", /s-maxage=\d+/);
      assert.equal((await res.arrayBuffer()).byteLength, 3);
    }
    assert.equal(drawn, 1);
  });

  it("falls back to the site card when there is no thread, or drawing fails or hangs", async (t) => {
    t.mock.method(console, "error", () => {});
    const render = async () => new ArrayBuffer(1);
    const cases: [string, Parameters<typeof handleShareCardWith>[0]][] = [
      ["missing", { getSql: async () => fakeSql([]), render }],
      ["bad id!", { getSql: async () => assert.fail("no query for a malformed id"), render }],
      [
        "broken",
        {
          getSql: async () => fakeSql([{ ...row, id: "broken" }]),
          render: async () => {
            throw new Error("boom");
          },
        },
      ],
      [
        "slow",
        {
          getSql: async () => fakeSql([{ ...row, id: "slow" }]),
          render: () => new Promise(() => {}),
          timeoutMs: 5,
        },
      ],
    ];
    for (const [id, wiring] of cases) {
      const res = await handleShareCardWith(wiring, request("x"), id);
      assert.equal(res.status, 302, id);
      assert.equal(res.headers.get("location"), "/og.jpg", id);
    }
  });
});
