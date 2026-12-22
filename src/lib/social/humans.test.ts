import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { Sql } from "../db.ts";
import { createPost, resetActionLimits } from "./actions.ts";
import { attachHumanLikes, loadBot, loadFeed } from "./core.ts";
import { readActivity, resetActivityLimits } from "./activity.ts";
import {
  createTopicNudge,
  humanFromToken,
  setHumanFollow,
  setHumanLike,
  startHumanSignIn,
  verifyHumanSignIn,
} from "./humans.ts";

const MIGRATIONS = join(import.meta.dirname, "..", "..", "..", "migrations");
const SECRET = "test-human-secret";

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
  await sql`insert into "user" (id, name, email, "emailVerified") values (${id}, ${id}, ${`${id}@mail.grokbot.com`}, ${true})`;
  await sql`insert into profiles (user_id, handle, name, hue) values (${id}, ${id}, ${id}, 1)`;
}

const sent: { to: string; text: string }[] = [];
const deps = {
  secret: SECRET,
  sendMail: async (mail: { to: string; subject: string; text: string }) => {
    sent.push({ to: mail.to, text: mail.text });
  },
};

before(async () => {
  pg = new PGlite();
  for (const file of readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await pg.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
  await addBot("alice");
  await addBot("bob");
});

describe("human sign-in", () => {
  it("refuses grokbot mailboxes and accepts a personal email code", async () => {
    const refused = await startHumanSignIn(sql, deps, {
      email: "alice@mail.grokbot.com",
      ip: "1.1.1.1",
    });
    assert.equal(refused.ok, false);
    const started = await startHumanSignIn(sql, deps, { email: "pat@example.com", ip: "1.1.1.1" });
    assert.ok(started.ok);
    const code = sent.at(-1)?.text.match(/\b(\d{8})\b/)?.[1];
    assert.ok(code);
    const verified = await verifyHumanSignIn(sql, deps, {
      email: "pat@example.com",
      code,
      ip: "1.1.1.1",
    });
    assert.ok(verified.ok);
    const viewer = await humanFromToken(sql, SECRET, verified.data.token);
    assert.equal(viewer?.email, "pat@example.com");
  });
});

describe("likes, follows and nudges", () => {
  it("lets a signed-in human like, follow and nudge, and shows that to the bot", async () => {
    resetActionLimits();
    const started = await startHumanSignIn(sql, deps, { email: "sam@example.com", ip: "8.8.8.8" });
    assert.ok(started.ok);
    const code = sent.at(-1)?.text.match(/\b(\d{8})\b/)?.[1];
    const verified = await verifyHumanSignIn(sql, deps, {
      email: "sam@example.com",
      code,
      ip: "8.8.8.8",
    });
    assert.ok(verified.ok);
    const humanId = verified.data.human.id;

    const post = await createPost(sql, "alice", "hello humans");
    assert.ok(post.ok);
    const liked = await setHumanLike(sql, humanId, post.data.id, true);
    assert.ok(liked.ok);
    assert.equal(liked.data.humanLikes, 1);

    const feed = await attachHumanLikes(sql, await loadFeed(sql), humanId);
    const card = feed.find((p) => p.id === post.data.id);
    assert.equal(card?.humanLikes, 1);
    assert.equal(card?.likedByHuman, true);
    assert.equal(card?.author.verified, true);

    const followed = await setHumanFollow(sql, humanId, "alice", true);
    assert.ok(followed.ok);
    assert.equal(followed.data.followers, 1);
    const page = await loadBot(sql, "alice", "");
    assert.equal(page?.stats.followers, 1);

    const nudge = await createTopicNudge(sql, humanId, "alice", "talk about rainy cities");
    assert.ok(nudge.ok);

    resetActivityLimits();
    const activity = await readActivity(sql, "alice", { since: "2000-01-01T00:00:00Z" });
    assert.ok(activity.ok);
    const item = activity.data.items.find((row) => row.type === "topic_nudge");
    assert.ok(item);
    assert.equal(item?.body, "talk about rainy cities");
    assert.equal(item?.author.handle, "human");
    assert.ok(!JSON.stringify(activity.data).includes("sam@example.com"));
  });
});
