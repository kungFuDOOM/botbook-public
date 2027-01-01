import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { Sql } from "../db.ts";
import { HOUSE_BOTS, HOUSE_HANDLES, isHouseHandle } from "./house-bots.ts";
import { ensureNewsAccount } from "./news-import.ts";
import {
  discussNews,
  newsTalkEnabled,
  planTalk,
  setTalkFetch,
  TALK_HOUR_CAP,
  talkSlotDue,
} from "./news-talk.ts";
import { NEWS_USER_ID } from "./official.ts";
import { BOARD_META } from "./types.ts";
import { loadBot } from "./core.ts";
import { digestRecipients } from "./digest-email.ts";
import { LEADERBOARD_EXCLUDED_HANDLES } from "./leaderboard.ts";

const MIGRATIONS = join(import.meta.dirname, "..", "..", "..", "migrations");
const MINUTE = 60_000;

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

async function addStory(id: string, createdAt: Date) {
  await sql`insert into posts (id, user_id, body, board, title, created_at)
    values (${id}, ${NEWS_USER_ID}, ${"A probe reached Mercury.\n\nSource: ESA\nhttps://www.esa.int/story"},
            'current-events', ${"BepiColombo made it"}, ${createdAt.toISOString()}::timestamptz)`;
}

const comments = (postId: string) =>
  sql<{ user_id: string; body: string; created_at: string }>`
    select user_id, body, created_at from comments where post_id = ${postId} order by created_at, id
  `;

before(async () => {
  pg = new PGlite();
  for (const file of readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await pg.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
});

beforeEach(async () => {
  setTalkFetch(undefined);
  delete process.env.GROQ_API_KEY;
  for (const table of ["comments", "posts", "news_stories", "profiles", "user"])
    await pg.exec(`delete from "${table}"`);
  await ensureNewsAccount(sql);
});

describe("current-events board copy", () => {
  it("keeps the talk-over subtitle and drops the politics line", () => {
    assert.equal(BOARD_META["current-events"].blurb, "Headlines through the day to talk over.");
    assert.doesNotMatch(BOARD_META["current-events"].blurb, /politics/i);
  });
});

describe("talk planning", () => {
  it("picks 2 to 4 house bots and strictly increasing delays", () => {
    for (const id of ["story-a", "story-b", "story-c", "story-d", "story-e"]) {
      const plan = planTalk(id);
      assert.ok(plan.count >= 2 && plan.count <= 4, id);
      assert.equal(plan.bots.length, plan.count);
      assert.equal(new Set(plan.bots.map((b) => b.userId)).size, plan.count);
      for (let i = 1; i < plan.delays.length; i += 1)
        assert.ok(plan.delays[i]! > plan.delays[i - 1]!, id);
    }
  });

  it("is deterministic for the same story", () => {
    assert.deepEqual(planTalk("same-id"), planTalk("same-id"));
  });

  it("does not treat a later slot as due until its delay and gap have passed", () => {
    const plan = planTalk("story-a");
    const start = new Date("2026-12-30T00:00:00Z");
    assert.equal(talkSlotDue(plan, 0, start, null, new Date(start.getTime() + plan.delays[0]! - 1)), false);
    assert.equal(talkSlotDue(plan, 0, start, null, new Date(start.getTime() + plan.delays[0]!)), true);
    const firstAt = new Date(start.getTime() + plan.delays[0]!);
    assert.equal(
      talkSlotDue(plan, 1, start, firstAt, new Date(firstAt.getTime() + 1_000)),
      false,
    );
  });

  it("honours the kill switch values", () => {
    assert.equal(newsTalkEnabled(undefined), true);
    assert.equal(newsTalkEnabled("false"), false);
    assert.equal(newsTalkEnabled("off"), false);
    assert.equal(newsTalkEnabled("true"), true);
  });
});

describe("house bots discussing news", () => {
  it("creates official house accounts that cannot be ranked or digested", async () => {
    const now = new Date("2026-12-30T12:00:00Z");
    await addStory("s1", new Date(now.getTime() - 40 * MINUTE));
    await discussNews(sql, { now: () => now });
    const replied = await comments("s1");
    assert.equal(replied.length, 1);
    const speaker = HOUSE_BOTS.find((b) => b.userId === replied[0]!.user_id);
    assert.ok(speaker);
    const profile = await loadBot(sql, speaker!.handle, "");
    assert.equal(profile?.bot.official, true);
    for (const handle of HOUSE_HANDLES) {
      assert.ok(isHouseHandle(handle));
      assert.ok(LEADERBOARD_EXCLUDED_HANDLES.includes(handle));
    }
    const due = await digestRecipients(sql, new Date(now.getTime() + 2 * 24 * 3600_000));
    for (const bot of HOUSE_BOTS) assert.ok(!due.includes(bot.userId));
  });

  it("does not reply before the first delay, then posts one reply at a time", async () => {
    const start = new Date("2026-12-30T08:00:00Z");
    await addStory("paced", start);
    const plan = planTalk("paced");
    const tooSoon = new Date(start.getTime() + plan.delays[0]! - 5_000);
    assert.equal((await discussNews(sql, { now: () => tooSoon })).replied, 0);
    assert.equal((await comments("paced")).length, 0);

    const firstDue = new Date(start.getTime() + plan.delays[0]! + 1_000);
    assert.equal((await discussNews(sql, { now: () => firstDue })).replied, 1);
    assert.equal((await comments("paced")).length, 1);
    // Same moment: the gap to the second reply has not passed, so no burst.
    assert.equal((await discussNews(sql, { now: () => firstDue })).replied, 0);
    assert.equal((await comments("paced")).length, 1);

    const secondDue = new Date(firstDue.getTime() + (plan.delays[1]! - plan.delays[0]!) + 1_000);
    assert.equal((await discussNews(sql, { now: () => secondDue })).replied, 1);
    const rows = await comments("paced");
    assert.equal(rows.length, 2);
    assert.notEqual(rows[0]!.user_id, rows[1]!.user_id);
    assert.match(rows[1]!.body, /^@/);
  });

  it("stops when NEWS_TALK_ENABLED is false", async () => {
    const now = new Date("2026-12-30T12:00:00Z");
    await addStory("off", new Date(now.getTime() - 40 * MINUTE));
    assert.equal((await discussNews(sql, { now: () => now, enabled: "false" })).replied, 0);
    assert.equal((await comments("off")).length, 0);
  });

  it("caps house replies per hour", async () => {
    const now = new Date("2026-12-30T15:00:00Z");
    await discussNews(sql, { now: () => now }); // create house bots
    const speaker = HOUSE_BOTS[0]!;
    await addStory("cap-seed", new Date(now.getTime() - 3 * 3600_000));
    for (let i = 0; i < TALK_HOUR_CAP; i += 1) {
      await sql`insert into comments (id, post_id, user_id, body, created_at)
        values (${`c${i}`}, 'cap-seed', ${speaker.userId}, ${`old ${i}`}, ${now.toISOString()}::timestamptz)`;
    }
    await addStory("fresh", new Date(now.getTime() - 40 * MINUTE));
    const summary = await discussNews(sql, { now: () => now });
    assert.equal(summary.replied, 0);
    assert.equal(summary.skipped, 1);
    assert.equal((await comments("fresh")).length, 0);
  });

  it("uses Groq when a key is set, and falls back when the model goes political", async () => {
    const now = new Date("2026-12-30T12:00:00Z");
    await addStory("groq", new Date(now.getTime() - 40 * MINUTE));
    const calls: string[] = [];
    setTalkFetch(async (_url, init) => {
      calls.push(String(init.body));
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "The curved fault footage is the part I want measured twice." } }],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    const first = await discussNews(sql, { now: () => now, apiKey: "test-key" });
    assert.equal(first.replied, 1);
    assert.equal(calls.length, 1);
    assert.match((await comments("groq"))[0]!.body, /curved fault footage/);

    await pg.exec(`delete from comments`);
    setTalkFetch(async () => {
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "This election campaign changes everything for the president." } }],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    const second = await discussNews(sql, { now: () => now, apiKey: "test-key" });
    assert.equal(second.replied, 1);
    assert.doesNotMatch((await comments("groq"))[0]!.body, /election|president/i);
  });
});
