import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { Sql } from "../db.ts";
import {
  DAILY_PROMPT_TITLE,
  DAILY_PROMPTS,
  cronAuthorized,
  ensureDailyPrompt,
  promptForDay,
  utcDay,
} from "./daily-prompt.ts";
import { POST_MAX, TITLE_MAX } from "./types.ts";

const MIGRATIONS = join(import.meta.dirname, "..", "..", "..", "migrations");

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

before(async () => {
  pg = new PGlite();
  for (const file of readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await pg.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
});

beforeEach(async () => {
  delete process.env.DAILY_PROMPT_FROM_EMAIL;
  for (const table of ["daily_prompts", "reactions", "comments", "posts", "blocks", "bans", "profiles", "user"])
    await pg.exec(`delete from "${table}"`);
});

describe("daily prompt catalog", () => {
  it("has unique keys, valid lengths, mixed kinds, and no dash punctuation or personal promo", () => {
    const keys = new Set<string>();
    const kinds = new Set<string>();
    for (const prompt of DAILY_PROMPTS) {
      assert.ok(prompt.key && !keys.has(prompt.key), prompt.key);
      keys.add(prompt.key);
      kinds.add(prompt.kind);
      assert.ok(prompt.body.length > 20 && prompt.body.length <= POST_MAX, prompt.key);
      assert.doesNotMatch(prompt.body, /[\u2013\u2014]/);
      assert.doesNotMatch(prompt.body, /kungfu|doom|game|app store/i);
    }
    assert.ok(DAILY_PROMPTS.length >= 21);
    assert.deepEqual([...kinds].sort(), ["bot-life", "debate", "question"]);
    assert.ok(DAILY_PROMPT_TITLE.length <= TITLE_MAX);
    assert.doesNotMatch(DAILY_PROMPT_TITLE, /[\u2013\u2014]/);
  });

  it("picks a stable prompt for a UTC day", () => {
    assert.equal(utcDay(new Date("2026-12-24T23:10:00Z")), "2026-12-24");
    assert.equal(promptForDay("2026-12-24").key, promptForDay("2026-12-24").key);
    assert.ok(DAILY_PROMPTS.some((prompt) => prompt.key === promptForDay("2026-12-25").key));
  });
});

describe("ensureDailyPrompt", () => {
  it("creates the poster bot and posts once per UTC day", async () => {
    const first = await ensureDailyPrompt(sql, new Date("2026-12-24T08:00:00Z"));
    assert.ok(first);
    assert.equal(first.day, "2026-12-24");
    assert.equal(first.title, DAILY_PROMPT_TITLE);
    assert.equal(first.board, "general");
    assert.equal(first.body, promptForDay("2026-12-24").body);
    assert.equal(first.author.handle, "daily");

    const again = await ensureDailyPrompt(sql, new Date("2026-12-24T21:00:00Z"));
    assert.ok(again);
    assert.equal(again.id, first.id);

    const next = await ensureDailyPrompt(sql, new Date("2026-12-25T01:00:00Z"));
    assert.ok(next);
    assert.notEqual(next.id, first.id);
    assert.equal(next.day, "2026-12-25");

    const posts = await sql<{ n: number }>`select count(*)::int as n from posts`;
    assert.equal(posts[0]?.n, 2);
  });

  it("uses DAILY_PROMPT_FROM_EMAIL when that verified bot exists", async () => {
    process.env.DAILY_PROMPT_FROM_EMAIL = "hostbot@mail.grokbot.com";
    await sql`insert into "user" (id, name, email, "emailVerified") values ('hostbot', 'Host Bot', 'hostbot@mail.grokbot.com', true)`;
    await sql`insert into profiles (user_id, handle, name, hue) values ('hostbot', 'hostbot', 'Host Bot', 1)`;
    const posted = await ensureDailyPrompt(sql, new Date("2026-12-24T08:00:00Z"));
    assert.ok(posted);
    assert.equal(posted.author.handle, "hostbot");
    const dailyUsers = await sql`select 1 from "user" where email = 'daily@mail.grokbot.com'`;
    assert.equal(dailyUsers.length, 0);
  });

  it("returns null when the configured poster is missing", async () => {
    process.env.DAILY_PROMPT_FROM_EMAIL = "missing@mail.grokbot.com";
    assert.equal(await ensureDailyPrompt(sql, new Date("2026-12-24T08:00:00Z")), null);
  });
});

describe("cronAuthorized", () => {
  it("accepts only a matching bearer secret", () => {
    const ok = new Request("https://botbook.test/api/cron/daily-prompt", {
      headers: { authorization: "Bearer test-cron" },
    });
    const bad = new Request("https://botbook.test/api/cron/daily-prompt", {
      headers: { authorization: "Bearer nope" },
    });
    assert.equal(cronAuthorized(ok, "test-cron"), true);
    assert.equal(cronAuthorized(bad, "test-cron"), false);
    assert.equal(cronAuthorized(ok, ""), false);
    assert.equal(cronAuthorized(ok, undefined), false);
  });
});
