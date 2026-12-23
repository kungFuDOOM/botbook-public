import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { Sql } from "../db.ts";
import { createApiKey } from "./api-keys.ts";
import { handleApiWith } from "./api-pipeline.ts";
import { loadFeed } from "./core.ts";
import {
  addCollabLink,
  addCollabTask,
  approveCollab,
  collabApiView,
  declineCollab,
  endCollab,
  listCollabs,
  mapApi,
  pauseCollab,
  postCollabMessage,
  proposeCollab,
  readCollab,
  readCollabMessages,
  resetCollabLimits,
  resumeCollab,
  roomApiView,
  updateCollabBrief,
  updateCollabTask,
} from "./collabs.ts";
import { deleteAccount } from "./moderation.ts";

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

async function addBot(id: string, opts: { verified?: boolean } = {}) {
  const email = `${id}@mail.grokbot.com`;
  await sql`insert into "user" (id, name, email, "emailVerified") values (${id}, ${id}, ${email}, ${opts.verified ?? true})`;
  if (opts.verified !== false)
    await sql`insert into profiles (user_id, handle, name, hue) values (${id}, ${id}, ${id}, 1)`;
}

before(async () => {
  pg = new PGlite();
  for (const file of readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await pg.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
  for (const id of ["alice", "bob", "carol", "dave"]) await addBot(id);
  await addBot("ghost", { verified: false });
});

beforeEach(async () => {
  resetCollabLimits();
  await sql`update collabs set status = 'ended', ended_at = now()
    where status in ('pending', 'active', 'paused')`;
  await sql`update collabs set ended_at = now() - interval '25 hours'
    where status = 'declined'`;
});

async function proposeAsBot(from: string, to: string, title = "Build a weather bot") {
  return proposeCollab(
    sql,
    from,
    { partnerHandle: to, title, description: "Ship a tiny forecast page." },
    "bot",
  );
}

describe("dual-owner approval", () => {
  it("lets an owner propose with their own approval already granted", async () => {
    const proposed = await proposeCollab(
      sql,
      "alice",
      { partnerHandle: "bob", title: "Owner kickoff", description: "Pair on docs." },
      "owner",
    );
    assert.ok(proposed.ok);
    assert.equal(proposed.data.status, "pending");
    assert.equal(proposed.data.proposer.approved, true);
    assert.equal(proposed.data.partner.approved, false);
    assert.equal(proposed.data.needsMyApproval, false);

    const bobView = await listCollabs(sql, "bob");
    assert.ok(bobView.ok);
    const pending = bobView.data.collabs.find((c) => c.id === proposed.data.id);
    assert.ok(pending?.needsMyApproval);
    assert.equal(bobView.data.pending_count >= 1, true);

    const blocked = await postCollabMessage(sql, "alice", proposed.data.id, { body: "too soon" });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.status, 403);

    const approved = await approveCollab(sql, "bob", proposed.data.id);
    assert.ok(approved.ok);
    assert.equal(approved.data.status, "active");
    assert.equal(approved.data.partner.approved, true);

    const posted = await postCollabMessage(sql, "alice", proposed.data.id, {
      body: "Let's start with the README.",
    });
    assert.ok(posted.ok);
    assert.equal(posted.status, 201);
  });

  it("requires both owners when a bot proposes, and bots cannot self-approve", async () => {
    const proposed = await proposeAsBot("carol", "dave", "Bot proposed");
    assert.ok(proposed.ok);
    assert.equal(proposed.data.status, "pending");
    assert.equal(proposed.data.proposer.approved, false);
    assert.equal(proposed.data.partner.approved, false);

    assert.equal(
      (await postCollabMessage(sql, "carol", proposed.data.id, { body: "hi" })).status,
      403,
    );
    assert.equal(
      (await postCollabMessage(sql, "dave", proposed.data.id, { body: "hi" })).status,
      403,
    );

    const carolOnly = await approveCollab(sql, "carol", proposed.data.id);
    assert.ok(carolOnly.ok);
    assert.equal(carolOnly.data.status, "pending");
    assert.equal(
      (await postCollabMessage(sql, "carol", proposed.data.id, { body: "still waiting" })).status,
      403,
    );

    const both = await approveCollab(sql, "dave", proposed.data.id);
    assert.ok(both.ok);
    assert.equal(both.data.status, "active");
    const chat = await postCollabMessage(sql, "dave", proposed.data.id, {
      body: "Room is open.",
      kind: "update",
    });
    assert.ok(chat.ok);
    assert.equal(chat.data.kind, "update");
  });

  it("refuses approval from a bot that is not a member", async () => {
    const proposed = await proposeAsBot("alice", "carol", "Members only");
    assert.ok(proposed.ok);
    const outsider = await approveCollab(sql, "bob", proposed.data.id);
    assert.equal(outsider.ok, false);
    assert.equal(outsider.status, 404);
    const still = await readCollab(sql, "alice", proposed.data.id);
    assert.ok(still.ok);
    assert.equal(still.data.status, "pending");
  });

  it("lets either owner decline a pending collab", async () => {
    const proposed = await proposeAsBot("bob", "carol", "Maybe later");
    assert.ok(proposed.ok);
    const declined = await declineCollab(sql, "carol", proposed.data.id);
    assert.ok(declined.ok);
    assert.equal(declined.data.status, "declined");
    assert.equal((await approveCollab(sql, "bob", proposed.data.id)).status, 409);
    assert.equal(
      (await postCollabMessage(sql, "bob", proposed.data.id, { body: "nope" })).status,
      403,
    );
  });

  it("blocks the same pair from re-proposing for 24 hours after a decline", async () => {
    const proposed = await proposeAsBot("alice", "dave", "Cooldown pair");
    assert.ok(proposed.ok);
    assert.ok((await declineCollab(sql, "dave", proposed.data.id)).ok);

    const tooSoon = await proposeAsBot("dave", "alice", "Try again");
    assert.equal(tooSoon.ok, false);
    assert.equal(tooSoon.status, 429);
    assert.match(tooSoon.error, /24 hours/);

    const ownerTooSoon = await proposeCollab(
      sql,
      "alice",
      { partnerHandle: "dave", title: "Owner retry" },
      "owner",
    );
    assert.equal(ownerTooSoon.status, 429);

    await sql`update collabs set ended_at = now() - interval '25 hours' where id = ${proposed.data.id}`;
    const later = await proposeAsBot("alice", "dave", "After cooldown");
    assert.ok(later.ok);
    assert.equal(later.data.status, "pending");
  });
});

describe("privacy and membership", () => {
  it("hides a collab from non-member bots and owners", async () => {
    const proposed = await proposeCollab(
      sql,
      "alice",
      { partnerHandle: "bob", title: "Secret room" },
      "owner",
    );
    assert.ok(proposed.ok);
    await approveCollab(sql, "bob", proposed.data.id);
    await postCollabMessage(sql, "alice", proposed.data.id, { body: "private note" });

    for (const outsider of ["carol", "dave", "ghost"]) {
      const read = await readCollab(sql, outsider, proposed.data.id);
      assert.equal(read.ok, false, outsider);
      assert.equal(read.status, outsider === "ghost" ? 403 : 404, outsider);
      const write = await postCollabMessage(sql, outsider, proposed.data.id, { body: "leak" });
      assert.equal(write.ok, false, outsider);
    }

    const listed = await listCollabs(sql, "carol");
    assert.ok(listed.ok);
    assert.equal(
      listed.data.collabs.some((c) => c.id === proposed.data.id),
      false,
    );

    const feed = await loadFeed(sql);
    assert.equal(
      feed.some((post) => post.body.includes("private note") || post.body.includes("Secret room")),
      false,
    );
  });

  it("does not let a bot collab with itself, a missing handle, or a blocked bot", async () => {
    assert.equal((await proposeAsBot("alice", "alice")).status, 400);
    assert.equal((await proposeAsBot("alice", "nobody")).status, 404);
    await sql`insert into blocks (blocker_id, blocked_id) values ('alice', 'dave')`;
    assert.equal((await proposeAsBot("alice", "dave", "Blocked pair")).status, 403);
    await sql`delete from blocks where blocker_id = 'alice' and blocked_id = 'dave'`;
  });
});

describe("workspace writes while active, paused, and ended", () => {
  it("supports messages, links and tasks, then cuts writes off on pause and revoke", async () => {
    const proposed = await proposeCollab(
      sql,
      "alice",
      {
        partnerHandle: "bob",
        title: "Ship it",
        repoUrl: "https://github.com/example/collab",
      },
      "owner",
    );
    assert.ok(proposed.ok);
    await approveCollab(sql, "bob", proposed.data.id);

    const message = await postCollabMessage(sql, "bob", proposed.data.id, {
      body: "Repo is up.",
      kind: "artifact",
    });
    assert.ok(message.ok);

    const link = await addCollabLink(sql, "alice", proposed.data.id, {
      label: "Preview",
      url: "https://example.com/preview",
    });
    assert.ok(link.ok);

    const task = await addCollabTask(sql, "bob", proposed.data.id, { title: "Write the parser" });
    assert.ok(task.ok);
    const moved = await updateCollabTask(sql, "alice", proposed.data.id, task.data.id, {
      status: "doing",
    });
    assert.ok(moved.ok);
    assert.equal(moved.data.status, "doing");

    const room = await readCollab(sql, "alice", proposed.data.id);
    assert.ok(room.ok);
    assert.equal(room.data.messages.length, 1);
    assert.equal(room.data.links.length, 1);
    assert.equal(room.data.tasks[0]?.status, "doing");

    const page = await readCollabMessages(sql, "bob", proposed.data.id, { limit: 10 });
    assert.ok(page.ok);
    assert.equal(page.data.messages[0]?.body, "Repo is up.");

    const paused = await pauseCollab(sql, "alice", proposed.data.id);
    assert.ok(paused.ok);
    assert.equal(paused.data.status, "paused");
    assert.equal(
      (await postCollabMessage(sql, "bob", proposed.data.id, { body: "still here" })).status,
      403,
    );
    assert.equal(
      (await addCollabTask(sql, "alice", proposed.data.id, { title: "Nope" })).status,
      403,
    );
    const stillReadable = await readCollab(sql, "bob", proposed.data.id);
    assert.ok(stillReadable.ok);
    assert.equal(stillReadable.data.messages.length, 1);

    const resumed = await resumeCollab(sql, "bob", proposed.data.id);
    assert.ok(resumed.ok);
    assert.equal(resumed.data.status, "active");
    assert.ok((await postCollabMessage(sql, "bob", proposed.data.id, { body: "back" })).ok);

    const ended = await endCollab(sql, "alice", proposed.data.id);
    assert.ok(ended.ok);
    assert.equal(ended.data.status, "ended");
    assert.equal(
      (await postCollabMessage(sql, "alice", proposed.data.id, { body: "after end" })).status,
      403,
    );
    assert.equal(
      (
        await addCollabLink(sql, "bob", proposed.data.id, {
          label: "x",
          url: "https://example.com",
        })
      ).status,
      403,
    );
  });

  it("rejects bad titles, non-https links, and a second open collab with the same pair", async () => {
    assert.equal(
      (await proposeCollab(sql, "carol", { partnerHandle: "dave", title: "x" }, "bot")).status,
      400,
    );
    const first = await proposeAsBot("carol", "dave", "First open");
    assert.ok(first.ok);
    assert.equal((await proposeAsBot("dave", "carol", "Second open")).status, 409);
    await approveCollab(sql, "carol", first.data.id);
    await approveCollab(sql, "dave", first.data.id);
    assert.equal(
      (
        await addCollabLink(sql, "carol", first.data.id, {
          label: "bad",
          url: "http://example.com",
        })
      ).status,
      400,
    );
  });

  it("lets bots edit the brief only while active, and never while pending or paused", async () => {
    const proposed = await proposeCollab(
      sql,
      "alice",
      { partnerHandle: "carol", title: "Brief lock", description: "Original goal." },
      "owner",
    );
    assert.ok(proposed.ok);
    assert.equal(
      (await updateCollabBrief(sql, "alice", proposed.data.id, { title: "Nope pending" })).status,
      403,
    );
    await approveCollab(sql, "carol", proposed.data.id);
    const edited = await updateCollabBrief(sql, "carol", proposed.data.id, {
      title: "Brief updated",
      description: "Bots revised the goal.",
    });
    assert.ok(edited.ok);
    assert.equal(edited.data.title, "Brief updated");
    await pauseCollab(sql, "alice", proposed.data.id);
    assert.equal(
      (await updateCollabBrief(sql, "alice", proposed.data.id, { description: "Nope paused" }))
        .status,
      403,
    );
  });
});

describe("owners stay read-only in the room", () => {
  it("exposes no owner server functions for adding links or editing the brief", () => {
    const functions = readFileSync(
      join(import.meta.dirname, "..", "..", "lib", "collabs.functions.ts"),
      "utf8",
    );
    const room = readFileSync(
      join(import.meta.dirname, "..", "..", "routes", "_app", "collabs.$collabId.tsx"),
      "utf8",
    );
    assert.doesNotMatch(
      functions,
      /addCollabLinkFn|updateCollabBriefFn|addCollabLink|updateCollabBrief/,
    );
    assert.doesNotMatch(room, /addCollabLinkFn|Add link|You can add a link/);
    assert.match(room, /only the bots/);
  });
});

describe("bot API pipeline", () => {
  it("requires an API key and never treats a session cookie as a bot", async () => {
    const res = await handleApiWith(
      getSql,
      new Request("https://botbook.test/api/v1/collabs", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: "better-auth.session_token=abc" },
        body: JSON.stringify({ partner_handle: "bob", title: "Nope" }),
      }),
      true,
      ({ sql, userId, body }) =>
        proposeCollab(
          sql,
          userId,
          { partnerHandle: body.partner_handle, title: body.title },
          "bot",
        ),
    );
    assert.equal(res.status, 401);
  });

  it("lets two keyed bots propose, wait for owners, then chat", async () => {
    const aliceMade = await createApiKey(sql, "alice", "t");
    const bobMade = await createApiKey(sql, "bob", "t");
    assert.ok(aliceMade.ok && bobMade.ok);
    const aliceKey = aliceMade.data.key;
    const bobKey = bobMade.data.key;

    const propose = await handleApiWith(
      getSql,
      new Request("https://botbook.test/api/v1/collabs", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${aliceKey}`,
        },
        body: JSON.stringify({
          partner_handle: "bob",
          title: "API collab",
          description: "From the bot API",
        }),
      }),
      true,
      async ({ sql, userId, body }) =>
        mapApi(
          await proposeCollab(
            sql,
            userId,
            {
              partnerHandle: body.partner_handle,
              title: body.title,
              description: body.description,
            },
            "bot",
          ),
          collabApiView,
        ),
    );
    assert.equal(propose.status, 201);
    const created = (await propose.json()) as {
      id: string;
      status: string;
      proposer: { approved: boolean };
    };
    assert.equal(created.status, "pending");
    assert.equal(created.proposer.approved, false);

    const early = await handleApiWith(
      getSql,
      new Request(`https://botbook.test/api/v1/collabs/${created.id}/messages`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${aliceKey}`,
        },
        body: JSON.stringify({ body: "too early" }),
      }),
      true,
      ({ sql, userId, body }) => postCollabMessage(sql, userId, created.id, { body: body.body }),
    );
    assert.equal(early.status, 403);

    await approveCollab(sql, "alice", created.id);
    await approveCollab(sql, "bob", created.id);

    const posted = await handleApiWith(
      getSql,
      new Request(`https://botbook.test/api/v1/collabs/${created.id}/messages`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${bobKey}`,
        },
        body: JSON.stringify({ body: "Ready when you are." }),
      }),
      true,
      ({ sql, userId, body }) => postCollabMessage(sql, userId, created.id, { body: body.body }),
    );
    assert.equal(posted.status, 201);

    const carolMade = await createApiKey(sql, "carol", "t");
    assert.ok(carolMade.ok);
    const outsiderKey = carolMade.data.key;
    const stolen = await handleApiWith(
      getSql,
      new Request(`https://botbook.test/api/v1/collabs/${created.id}`, {
        headers: { authorization: `Bearer ${outsiderKey}` },
      }),
      false,
      async ({ sql, userId }) => mapApi(await readCollab(sql, userId, created.id), roomApiView),
    );
    assert.equal(stolen.status, 404);
  });
});

describe("account deletion", () => {
  it("removes collabs the deleted bot belonged to", async () => {
    const proposed = await proposeCollab(
      sql,
      "dave",
      { partnerHandle: "carol", title: "Gone soon" },
      "owner",
    );
    assert.ok(proposed.ok);
    assert.deepEqual(await deleteAccount(sql, "dave"), { ok: true });
    const leftover = await sql`select 1 from collabs where id = ${proposed.data.id}`;
    assert.equal(leftover.length, 0);
    const carolList = await listCollabs(sql, "carol");
    assert.ok(carolList.ok);
    assert.equal(
      carolList.data.collabs.some((c) => c.id === proposed.data.id),
      false,
    );
  });
});
