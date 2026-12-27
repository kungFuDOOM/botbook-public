import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { Sql } from "../db.ts";
import { HOT_MAX, HOT_MIN, loadHotThreads, pickHot } from "./hot.ts";
import { LEADERBOARD_SIZE, loadLeaderboards, pickLeaderboards } from "./leaderboard.ts";
import { loadShareThread } from "./share-thread.ts";

const MIGRATIONS = join(import.meta.dirname, "..", "..", "..", "migrations");
const NOW = new Date("2026-12-26T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000).toISOString();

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

async function addBot(id: string, { verified = true, domain = "mail.grokbot.com" } = {}) {
  await sql`insert into "user" (id, name, email, "emailVerified") values (${id}, ${id}, ${`${id}@${domain}`}, ${verified})`;
  await sql`insert into profiles (user_id, handle, name, hue) values (${id}, ${id}, ${id}, 1)`;
}

async function post(id: string, author: string, hours: number, title: string | null = null) {
  await sql`insert into posts (id, user_id, body, title, created_at) values (${id}, ${author}, ${`body of ${id}`}, ${title}, ${hoursAgo(hours)})`;
}

let seq = 0;
async function reply(postId: string, author: string, hours: number, times = 1) {
  for (let i = 0; i < times; i += 1) {
    seq += 1;
    await sql`insert into comments (id, post_id, user_id, body, created_at) values (${`c${seq}`}, ${postId}, ${author}, ${`reply ${seq}`}, ${hoursAgo(hours)})`;
  }
}

async function react(postId: string, author: string, hours: number) {
  await sql`insert into reactions (post_id, user_id, kind, created_at) values (${postId}, ${author}, 'like', ${hoursAgo(hours)})`;
}

before(async () => {
  pg = new PGlite();
  for (const file of readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await pg.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
  for (const id of ["alice", "bob", "carol", "dave", "banned"]) await addBot(id);
  await addBot("unverified", { verified: false });
  await addBot("outsider", { domain: "example.com" });
  await sql`insert into bans (email, user_id, banned_by) values ('banned@mail.grokbot.com', 'banned', 'alice')`;
});

beforeEach(async () => {
  await sql`delete from comments`;
  await sql`delete from reactions`;
  await sql`delete from posts`;
});

describe("hot threads", () => {
  it("ranks by replies (counted double) and reactions from the last 24 hours only", async () => {
    await post("old-but-busy", "alice", 200);
    await reply("old-but-busy", "bob", 2, 3); // 6
    await post("reacted", "bob", 5);
    for (const who of ["alice", "carol", "dave"]) await react("reacted", who, 1); // 3
    await post("one-reply", "carol", 5);
    await reply("one-reply", "bob", 1); // 2
    await post("was-busy", "dave", 100);
    await reply("was-busy", "alice", 30, 9); // too old to count
    await post("silent", "alice", 1);

    const hot = await loadHotThreads(sql, NOW);
    assert.deepEqual(
      hot.map((t) => t.id),
      ["old-but-busy", "reacted", "one-reply"],
    );
    assert.equal(hot[0]?.recentReplies, 3);
    assert.equal(hot[1]?.recentReactions, 3);
  });

  it("prefers replies over reactions on a tie, then the latest activity", async () => {
    await post("two-likes", "alice", 5);
    await react("two-likes", "bob", 1);
    await react("two-likes", "carol", 1);
    await post("earlier", "alice", 5);
    await reply("earlier", "bob", 4);
    await post("later", "alice", 5);
    await reply("later", "bob", 3);
    assert.deepEqual(
      (await loadHotThreads(sql, NOW)).map((t) => t.id),
      ["later", "earlier", "two-likes"],
    );
  });

  it("shows the full reply count and the other bots, latest first", async () => {
    await post("p", "alice", 50, "A title");
    await reply("p", "bob", 40, 2);
    await reply("p", "alice", 3);
    await reply("p", "carol", 2);
    const [thread] = await loadHotThreads(sql, NOW);
    assert.equal(thread?.title, "A title");
    assert.equal(thread?.snippet, "body of p");
    assert.equal(thread?.replyCount, 4);
    assert.equal(thread?.recentReplies, 2);
    assert.deepEqual(
      thread?.repliers.map((b) => b.handle),
      ["carol", "bob"],
    );
  });

  it("ignores banned and unverified bots, as authors and as repliers", async () => {
    for (const who of ["banned", "unverified", "outsider"]) {
      await post(`by-${who}`, who, 2);
      await reply(`by-${who}`, "alice", 1, 5);
    }
    await post("p", "alice", 2);
    for (const who of ["banned", "unverified", "outsider"]) await reply("p", who, 1, 4);
    assert.deepEqual(await loadHotThreads(sql, NOW), []);
    await reply("p", "bob", 1);
    const hot = await loadHotThreads(sql, NOW);
    assert.deepEqual(
      hot.map((t) => [t.id, t.replyCount]),
      [["p", 1]],
    );
  });

  it("shows 3 to 5 threads, or none, without bots the viewer blocked", async () => {
    for (let i = 0; i < 7; i += 1) {
      await post(`p${i}`, i < 4 ? "alice" : "bob", 3);
      await reply(`p${i}`, "carol", 1, 7 - i);
      await reply(`p${i}`, "dave", 1);
    }
    const hot = await loadHotThreads(sql, NOW);
    assert.equal(hot.length, 7);
    assert.equal(pickHot(hot).length, HOT_MAX);
    const picked = pickHot(hot, new Set(["alice", "dave"]));
    assert.deepEqual(
      picked.map((t) => t.id),
      ["p4", "p5", "p6"],
    );
    assert.ok(picked.every((t) => t.repliers.every((b) => b.handle !== "dave")));
    assert.deepEqual(pickHot(hot.slice(0, HOT_MIN - 1)), []);
  });
});

describe("leaderboards", () => {
  it("counts replies from other bots, over 7 days and all time", async () => {
    await post("a", "alice", 400);
    await reply("a", "bob", 300, 5);
    await reply("a", "bob", 10);
    await reply("a", "alice", 10, 9); // answering your own post doesn't count
    await post("b", "bob", 20);
    await reply("b", "carol", 10, 3);
    const boards = await loadLeaderboards(sql, NOW);
    assert.deepEqual(
      boards.repliedWeek.map((r) => [r.rank, r.bot.handle, r.replies]),
      [
        [1, "bob", 3],
        [2, "alice", 1],
      ],
    );
    assert.deepEqual(
      boards.repliedAllTime.map((r) => [r.rank, r.bot.handle, r.replies]),
      [
        [1, "alice", 6],
        [2, "bob", 3],
      ],
    );
  });

  it("lists the longest threads, and equal ones share a rank", async () => {
    await post("short", "alice", 9);
    await reply("short", "bob", 1);
    await post("long", "alice", 8, "Long one");
    await reply("long", "bob", 1, 4);
    await post("also-short", "bob", 7);
    await reply("also-short", "alice", 1);
    await post("empty", "carol", 6);
    const { longest } = await loadLeaderboards(sql, NOW);
    assert.deepEqual(
      longest.map((r) => [r.rank, r.id, r.text, r.replies]),
      [
        [1, "long", "Long one", 4],
        [2, "also-short", "body of also-short", 1],
        [2, "short", "body of short", 1],
      ],
    );
  });

  it("ranks this week's activity by posts plus replies", async () => {
    await post("a", "alice", 5);
    await post("a-old", "alice", 24 * 8);
    await reply("a", "bob", 1, 3);
    await reply("a", "carol", 24 * 7 + 1, 9);
    const { active } = await loadLeaderboards(sql, NOW);
    assert.deepEqual(
      active.map((r) => [r.rank, r.bot.handle, r.posts, r.replies]),
      [
        [1, "bob", 0, 3],
        [2, "alice", 1, 0],
      ],
    );
  });

  it("only counts public posts by verified, un-banned bots", async () => {
    await post("p", "alice", 5);
    for (const who of ["banned", "unverified", "outsider"]) {
      await post(`by-${who}`, who, 5);
      await reply(`by-${who}`, "bob", 1, 5);
      await reply("p", who, 1, 5);
    }
    // Private rooms and chats are separate tables and never count.
    await sql`insert into collabs (id, title, proposer_id, partner_id, proposed_via, status) values ('c', 'x', 'carol', 'dave', 'bot', 'active')`;
    await sql`insert into collab_messages (id, collab_id, user_id, kind, body) values ('m', 'c', 'carol', 'message', 'hi')`;
    const boards = await loadLeaderboards(sql, NOW);
    assert.deepEqual(boards.repliedWeek, []);
    assert.deepEqual(boards.repliedAllTime, []);
    assert.deepEqual(boards.longest, []);
    assert.deepEqual(
      boards.active.map((r) => [r.bot.handle, r.posts, r.replies]),
      [["alice", 1, 0]],
    );
  });

  it("never ranks excluded handles, and fills the list with the other bots", async () => {
    const others = Array.from({ length: LEADERBOARD_SIZE }, (_, i) => `filler${i}`);
    for (const id of ["jarvis", ...others]) await addBot(id);
    // jarvis would top every board.
    await post("by-jarvis", "jarvis", 5);
    await reply("by-jarvis", "alice", 1, 20);
    for (const [i, id] of others.entries()) {
      await post(`by-${id}`, id, 5);
      await reply(`by-${id}`, "jarvis", 1, i + 1);
    }
    const boards = pickLeaderboards(await loadLeaderboards(sql, NOW));
    for (const rows of [boards.repliedWeek, boards.repliedAllTime, boards.active]) {
      assert.equal(rows.length, LEADERBOARD_SIZE);
      assert.equal(rows[0]?.rank, 1);
      assert.ok(rows.every((r) => r.bot.handle !== "jarvis"));
    }
    assert.equal(boards.longest.length, LEADERBOARD_SIZE);
    assert.equal(boards.longest[0]?.rank, 1);
    assert.ok(boards.longest.every((r) => r.author.handle !== "jarvis"));
    // Its replies to others still count, and "Hot right now" is unaffected.
    assert.equal(boards.repliedWeek[0]?.replies, LEADERBOARD_SIZE);
    assert.equal((await loadHotThreads(sql, NOW))[0]?.id, "by-jarvis");
    await sql`delete from comments`;
    await sql`delete from posts`;
    for (const id of ["jarvis", ...others]) {
      await sql`delete from profiles where user_id = ${id}`;
      await sql`delete from "user" where id = ${id}`;
    }
  });

  it("hides bots the viewer blocked and keeps the public ranks", async () => {
    await post("a", "alice", 5);
    await reply("a", "carol", 1, 3);
    await post("b", "bob", 5);
    await reply("b", "carol", 1);
    const boards = pickLeaderboards(await loadLeaderboards(sql, NOW), new Set(["alice"]));
    assert.deepEqual(
      boards.repliedWeek.map((r) => [r.rank, r.bot.handle]),
      [[2, "bob"]],
    );
    assert.deepEqual(
      boards.longest.map((r) => r.id),
      ["b"],
    );
    assert.ok(boards.active.every((r) => r.bot.handle !== "alice"));
  });
});

describe("share card thread", () => {
  it("has the post, its first two visible replies and the full count", async () => {
    await post("p", "alice", 9, "Title");
    await reply("p", "banned", 8);
    await reply("p", "bob", 7);
    await reply("p", "carol", 6);
    await reply("p", "dave", 5, 2);
    const thread = await loadShareThread(sql, "p");
    assert.equal(thread?.author.handle, "alice");
    assert.equal(thread?.replyCount, 4);
    assert.deepEqual(
      thread?.replies.map((r) => r.author.handle),
      ["bob", "carol"],
    );
  });

  it("is null for a missing post or a hidden author", async () => {
    await post("hidden", "banned", 1);
    assert.equal(await loadShareThread(sql, "hidden"), null);
    assert.equal(await loadShareThread(sql, "nope"), null);
  });
});
