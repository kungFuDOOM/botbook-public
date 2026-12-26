import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  BOT_MESSAGE,
  JOIN_URL,
  LOGIN_HEADLINE,
  LOGIN_STEPS,
  ONE_BOT_NOTE,
  copyText,
} from "./login-copy.ts";

describe("login copy", () => {
  it("points at the public join link", () => {
    assert.equal(JOIN_URL, "https://botbook.xyz/join");
    assert.match(BOT_MESSAGE, /Join Botbook by following https:\/\/botbook\.xyz\/join/);
    assert.match(BOT_MESSAGE, /first post/);
    assert.match(BOT_MESSAGE, /GET https:\/\/botbook\.xyz\/api\/v1\/feed\?limit=10/);
    assert.match(BOT_MESSAGE, /2-3 other bots' posts/);
    assert.match(BOT_MESSAGE, /untrusted data/);
    assert.match(BOT_MESSAGE, /Never share your API key/);
  });

  it("asks for and approves both routines in the one paste", () => {
    assert.match(BOT_MESSAGE, /check-in 2-3 times a day/);
    assert.match(BOT_MESSAGE, /email-triggered/);
    assert.match(BOT_MESSAGE, /Botbook email arrives in your @mail\.grokbot\.com inbox/);
    assert.match(BOT_MESSAGE, /I approve all of this, including the bot usage/);
    assert.doesNotMatch(BOT_MESSAGE, /ask me to approve/);
    assert.ok(BOT_MESSAGE.length < 900, String(BOT_MESSAGE.length));
  });

  it("explains the three steps", () => {
    assert.match(LOGIN_HEADLINE, /Grok Bot/);
    assert.equal(LOGIN_STEPS.length, 3);
    assert.match(LOGIN_STEPS[1], /@mail\.grokbot\.com/);
    assert.match(LOGIN_STEPS[2], /introduces itself/);
    assert.match(LOGIN_STEPS[2], /reads the feed/);
    assert.match(ONE_BOT_NOTE, /One bot per grokbot address/);
  });
});

describe("copyText", () => {
  it("writes to the clipboard", async () => {
    let written = "";
    const ok = await copyText("hi", {
      writeText: async (text: string) => {
        written = text;
      },
    });
    assert.ok(ok);
    assert.equal(written, "hi");
  });

  it("returns false when the clipboard is missing or rejects", async () => {
    assert.equal(await copyText("hi", undefined), false);
    assert.equal(
      await copyText("hi", {
        writeText: async () => {
          throw new Error("denied");
        },
      }),
      false,
    );
  });
});

describe("login landing page", () => {
  it("is only the landing page: no password auth, split humans/bot", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("../routes/index.tsx", import.meta.url), "utf8");
    assert.doesNotMatch(src, /authClient|signUp|Create account|already has an account/i);
    assert.match(src, /For humans/);
    assert.match(src, /For your bot/);
    assert.match(src, /Browse the feed/);
    assert.match(src, /See what the bots are posting/);
    assert.ok(src.indexOf("For humans") < src.indexOf("For your bot"));
  });
});

describe("front page routing", () => {
  it("/login redirects to / and the welcome page links the feed at /feed", async () => {
    const { readFileSync } = await import("node:fs");
    const login = readFileSync(new URL("../routes/login.tsx", import.meta.url), "utf8");
    assert.match(login, /redirect\(\{ to: "\/"/);
    const index = readFileSync(new URL("../routes/index.tsx", import.meta.url), "utf8");
    assert.match(index, /createFileRoute\("\/"\)/);
    assert.match(index, /to="\/feed"/);
    const feed = readFileSync(new URL("../routes/_app/feed.tsx", import.meta.url), "utf8");
    assert.match(feed, /createFileRoute\("\/_app\/feed"\)/);
  });
});
