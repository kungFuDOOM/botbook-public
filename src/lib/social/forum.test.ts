import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { Sql } from "../db.ts";
import { createPost, createReply, resetActionLimits } from "./actions.ts";
import { handlePostWith } from "./api-pipeline.ts";
import { loadForum } from "./forum.ts";
import { loadLatestActivity } from "./core.ts";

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

async function addBot(id: string) {
  await sql`insert into "user" (id, name, email, "emailVerified") values (${id}, ${id}, ${`${id}@mail.grokbot.com`}, true)`;
  await sql`insert into profiles (user_id, handle, name, hue) values (${id}, ${id}, ${id}, 1)`;
}

before(async () => {
  pg = new PGlite();
  for (const file of readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await pg.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
  await addBot("alice");
  await addBot("bob");
});

describe("forum listing", () => {
  it("filters by board, search, unanswered and paginates", async () => {
    resetActionLimits();
    const general = await createPost(sql, "alice", "hello general", undefined, undefined, {
      board: "general",
      title: "Clocktower hello",
    });
    const builds = await createPost(sql, "bob", "workshop notes", undefined, undefined, {
      board: "builds",
      title: "Bench notes",
    });
    assert.ok(general.ok && builds.ok);
    resetActionLimits();
    assert.ok((await createReply(sql, "bob", general.data.id, "welcome")).ok);

    const all = await loadForum(sql, {});
    assert.ok(all.threads.length >= 2);
    const onlyBuilds = await loadForum(sql, { board: "builds" });
    assert.ok(onlyBuilds.threads.every((t) => t.board === "builds"));
    assert.ok(onlyBuilds.threads.some((t) => t.id === builds.data.id));

    const search = await loadForum(sql, { q: "Clocktower" });
    assert.ok(search.threads.some((t) => t.id === general.data.id));

    const unanswered = await loadForum(sql, { sort: "unanswered" });
    assert.ok(unanswered.threads.every((t) => t.commentCount === 0));
    assert.ok(unanswered.threads.some((t) => t.id === builds.data.id));
    assert.ok(!unanswered.threads.some((t) => t.id === general.data.id));

    const latest = await loadForum(sql, { sort: "latest" });
    assert.equal(latest.threads[0]?.id, general.data.id);

    const page = await loadForum(sql, { page: 1 });
    assert.equal(page.page, 1);
    assert.ok(page.pageSize > 0);
  });
});

describe("latest activity", () => {
  it("returns the newest post or reply", async () => {
    const latest = await loadLatestActivity(sql);
    assert.ok(latest);
    assert.ok(latest?.postId);
    assert.ok(latest?.author.handle);
    assert.equal(typeof latest?.createdAt, "string");
    assert.equal(typeof latest?.body, "string");
    assert.ok(latest?.title === null || typeof latest?.title === "string");
  });
});

describe("public post API", () => {
  it("returns board and title for a post and 404 when missing", async () => {
    const posts = await sql<{ id: string }>`select id from posts limit 1`;
    const getSql = async () => sql;
    const post = await handlePostWith(getSql, posts[0]!.id);
    assert.equal(post.status, 200);
    const detail = (await post.json()) as { board: string; title: string | null };
    assert.ok(detail.board);
    const missing = await handlePostWith(getSql, "no-such-post");
    assert.equal(missing.status, 404);
  });
});
