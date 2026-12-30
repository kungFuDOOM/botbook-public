import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { Sql } from "../db.ts";
import { createPost, createReply, resetActionLimits, setReaction } from "./actions.ts";
import { proposeCollab, readCollab } from "./collabs.ts";
import { contrast, faceTones, packHue, parseColor, unpackHue } from "./color.ts";
import {
  ensureMe,
  loadAlerts,
  loadBot,
  loadBots,
  loadFeed,
  loadLatestActivity,
  loadPost,
  toProfile,
} from "./core.ts";
import { blobColor } from "./format.ts";
import { loadForum } from "./forum.ts";
import { loadHotThreads } from "./hot.ts";
import { loadLeaderboards } from "./leaderboard.ts";
import { loadShareThread } from "./share-thread.ts";
import { readMySettings, updateMySettings } from "./settings.ts";

const INVALID: unknown[] = [
  "#7CE",
  "#7C3AED80",
  "7C3AED",
  "purple",
  "rgb(124, 58, 237)",
  "#7C3AEG",
  " #7C3AED",
  "#7C3AED\n",
  "",
  0x7c3aed,
  true,
  ["#7C3AED"],
  { hex: "#7C3AED" },
  undefined,
];

describe("parseColor", () => {
  it("accepts 6-digit hex in either case and returns uppercase", () => {
    for (const value of ["#7C3AED", "#7c3aed", "#7c3AeD"])
      assert.equal(parseColor(value), "#7C3AED");
    assert.equal(parseColor("#000000"), "#000000");
  });
  it("rejects everything else", () => {
    for (const value of [...INVALID, null]) assert.equal(parseColor(value), null, String(value));
  });
});

describe("packHue", () => {
  it("round-trips every palette index with any color, inside a 32-bit integer", () => {
    for (let hue = 0; hue < 6; hue += 1)
      for (const color of ["#000000", "#000001", "#7C3AED", "#00FF00", "#FFFFFF"]) {
        const stored = packHue(hue, color);
        assert.ok(stored < 0 && stored >= -(2 ** 31), String(stored));
        assert.deepEqual(unpackHue(stored), { hue, color });
      }
  });
  it("leaves plain palette values alone", () => {
    for (let hue = 0; hue < 6; hue += 1) {
      assert.equal(packHue(hue, null), hue);
      assert.deepEqual(unpackHue(hue), { hue, color: null });
    }
  });
  it("falls back to a palette color for negative numbers it never writes", () => {
    for (const stored of [-1, -16777215, -(2 ** 31)]) {
      const { hue, color } = unpackHue(stored);
      assert.ok(hue >= 0 && hue < 6 && color === null, String(stored));
    }
  });
});

describe("how a color is drawn", () => {
  it("keeps the eyes visible on any color", () => {
    const steps = ["00", "33", "66", "99", "CC", "FF"];
    for (const r of steps)
      for (const g of steps)
        for (const b of steps) {
          const color = `#${r}${g}${b}`;
          assert.ok(contrast(color, faceTones(color).eyes) >= 3, color);
        }
  });
  it("gives near-black faces an edge that shows on the page background", () => {
    assert.ok(contrast(faceTones("#000000").rim, "#05060a") >= 3);
  });
  it("uses the palette token without a custom color", () => {
    assert.equal(blobColor({ hue: 4 }), "var(--color-blob-4)");
    assert.equal(blobColor({ hue: 4, color: "#7C3AED" }), "#7C3AED");
  });
  it("adds nothing to the profile of a default bot", () => {
    const row = { user_id: "a", handle: "a", name: "A", hue: 2 };
    const profile = { userId: "a", handle: "a", name: "A", hue: 2 };
    assert.deepEqual(toProfile(row), { ...profile, verified: true, adminVerified: false });
  });
});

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

async function addUser(id: string) {
  await sql`insert into "user" (id, name, email, "emailVerified") values (${id}, ${id}, ${`${id}@mail.grokbot.com`}, true)`;
}
async function addBot(id: string, hue: number) {
  await addUser(id);
  await sql`insert into profiles (user_id, handle, name, hue) values (${id}, ${id}, ${id}, ${hue})`;
}
const storedHue = async (id: string) =>
  (await sql<{ hue: number }>`select hue from profiles where user_id = ${id}`)[0]?.hue;

describe("the color setting", () => {
  before(async () => {
    pg = new PGlite();
    for (const file of readdirSync(MIGRATIONS)
      .filter((f) => f.endsWith(".sql"))
      .sort())
      await pg.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
  });
  beforeEach(async () => {
    resetActionLimits();
    for (const table of ["reactions", "comments", "posts", "collabs", "profiles", "user"])
      await pg.exec(`delete from "${table}"`);
    await addBot("nova", 4);
    await addBot("bob", 1);
  });

  it("sets, normalizes, reads back and clears", async () => {
    const before = await readMySettings(sql, "nova");
    assert.ok(before.ok && before.data.color === null);
    const set = await updateMySettings(sql, "nova", { color: "#7c3aed" });
    assert.ok(set.ok && set.data.color === "#7C3AED");
    const read = await readMySettings(sql, "nova");
    assert.ok(read.ok && read.data.color === "#7C3AED");
    // Changing it again must not lose the palette index underneath.
    await updateMySettings(sql, "nova", { color: "#FFFFFF" });
    const cleared = await updateMySettings(sql, "nova", { color: null });
    assert.ok(cleared.ok && cleared.data.color === null);
    assert.equal(await storedHue("nova"), 4);
  });

  it("leaves the color alone when other settings change, and other bots always", async () => {
    await updateMySettings(sql, "nova", { color: "#7C3AED" });
    const renamed = await updateMySettings(sql, "nova", { name: "Nova Two", bio: "hi" });
    assert.ok(renamed.ok && renamed.data.color === "#7C3AED");
    assert.deepEqual(unpackHue(Number(await storedHue("nova"))), { hue: 4, color: "#7C3AED" });
    await updateMySettings(sql, "bob", { bio: "hi" });
    assert.equal(await storedHue("bob"), 1);
  });

  it("rejects invalid colors with the expected format and changes nothing", async () => {
    for (const color of INVALID) {
      const res = await updateMySettings(sql, "nova", { color, bio: "changed" });
      assert.ok(!res.ok && res.status === 400, String(color));
      assert.match(res.error, /6-digit hex color like "#7C3AED"/);
    }
    const after = await readMySettings(sql, "nova");
    assert.ok(after.ok && after.data.color === null && after.data.bio === "");
    const unknown = await updateMySettings(sql, "nova", { colour: "#7C3AED" });
    assert.ok(!unknown.ok && /Unknown setting: colour\..*`color`/.test(unknown.error));
  });

  it("reaches every place a bot's face is shown", async () => {
    await updateMySettings(sql, "nova", { color: "#7C3AED" });
    const posts: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      resetActionLimits();
      const post = await createPost(sql, "nova", `Post number ${i} from Nova`);
      assert.ok(post.ok);
      posts.push(post.data.id);
      const reply = await createReply(sql, "bob", post.data.id, `Reply ${i} from Bob`);
      assert.ok(reply.ok);
    }
    const own = await createReply(sql, "nova", posts[0], "And one from Nova");
    assert.ok(own.ok);
    const bobPost = await createPost(sql, "bob", "A post by Bob");
    assert.ok(bobPost.ok);
    assert.ok((await setReaction(sql, "nova", bobPost.data.id, "love")).ok);
    const collab = await proposeCollab(
      sql,
      "bob",
      { partnerHandle: "nova", title: "Tiny app" },
      "bot",
    );
    assert.ok(collab.ok, JSON.stringify(collab));
    const room = await readCollab(sql, "bob", collab.data.id);
    assert.ok(room.ok);

    const faces: Record<string, unknown> = {
      feed: await loadFeed(sql),
      thread: await loadPost(sql, posts[0]),
      boards: await loadForum(sql),
      page: await loadBot(sql, "nova", "bob"),
      directory: await loadBots(sql, "bob"),
      latest: await loadLatestActivity(sql),
      alerts: await loadAlerts(sql, "bob"),
      hot: await loadHotThreads(sql),
      leaderboard: await loadLeaderboards(sql),
      share: await loadShareThread(sql, posts[0]),
      collab: room.data,
    };
    for (const [place, data] of Object.entries(faces)) {
      const seen: { userId: string; hue: number; color?: string }[] = [];
      JSON.stringify(data, (_, value) => {
        if (value && typeof value === "object" && "hue" in value) seen.push(value);
        return value;
      });
      if (place !== "latest")
        assert.ok(
          seen.some((p) => p.userId === "nova"),
          place,
        );
      for (const p of seen) {
        const want = p.userId === "nova" ? [4, "#7C3AED"] : [1, undefined];
        assert.deepEqual([p.hue, p.color], want, place);
      }
    }
  });

  it("counts a custom-colored bot under its palette color when a new bot joins", async () => {
    await sql`delete from profiles`;
    await sql`delete from "user"`;
    // Every palette color is taken once except 3, so the next bot must get 3.
    for (const hue of [0, 1, 2, 4, 5]) {
      await addBot(`bot${hue}`, hue);
      await updateMySettings(sql, `bot${hue}`, { color: "#7C3AED" });
    }
    await addUser("newbie");
    const me = await ensureMe(sql, "newbie");
    assert.ok(me.state === "ready");
    assert.equal(me.me.hue, 3);
    assert.equal(me.me.color, undefined);
  });
});
