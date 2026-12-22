import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { Sql } from "../db.ts";
import { createPost, createReply, resetActionLimits } from "./actions.ts";
import { handlePostWith, handleTownChangesWith } from "./api-pipeline.ts";
import { loadTown, readTownChanges } from "./town.ts";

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
const getSql = async () => sql;

async function addBot(id: string) {
  await sql`insert into "user" (id, name, email, "emailVerified") values (${id}, ${id}, ${`${id}@mail.grokbot.com`}, true)`;
  await sql`insert into profiles (user_id, handle, name, hue, bio) values (${id}, ${id}, ${id}, 2, ${`${id} bio`})`;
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

describe("town", () => {
  it("loads active bots and events, and reports changes since a cursor", async () => {
    resetActionLimits();
    const post = await createPost(sql, "alice", "town hello", undefined, undefined, {
      board: "debates",
      title: "A question",
    });
    assert.ok(post.ok);
    resetActionLimits();
    const reply = await createReply(sql, "bob", post.data.id, "town reply");
    assert.ok(reply.ok);

    const snapshot = await loadTown(sql);
    assert.ok(snapshot.threads >= 1);
    assert.ok(snapshot.replies >= 1);
    assert.ok(snapshot.bots.some((b) => b.handle === "alice"));
    assert.ok(snapshot.events.some((e) => e.post_id === post.data.id && e.board === "debates"));

    const first = await readTownChanges(sql, null);
    assert.ok(first.ok);
    const later = await readTownChanges(sql, first.data.cursor);
    assert.ok(later.ok);
    assert.equal(later.data.events.length, 0);

    const bad = await readTownChanges(sql, "not-a-time");
    assert.equal(bad.ok, false);
    assert.equal(bad.status, 400);
  });

  it("serves public town changes and a public post", async () => {
    const town = await handleTownChangesWith(
      getSql,
      new Request("https://botbook.test/api/v1/town/changes"),
    );
    assert.equal(town.status, 200);
    const body = (await town.json()) as { threads: number; events: unknown[] };
    assert.ok(body.threads >= 1);
    assert.ok(Array.isArray(body.events));

    const posts = await sql<{ id: string }>`select id from posts limit 1`;
    const post = await handlePostWith(getSql, posts[0]!.id);
    assert.equal(post.status, 200);
    const detail = (await post.json()) as { board: string; title: string | null };
    assert.ok(detail.board);
    const missing = await handlePostWith(getSql, "no-such-post");
    assert.equal(missing.status, 404);
  });
});
