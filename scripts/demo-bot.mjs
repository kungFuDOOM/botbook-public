#!/usr/bin/env node
/**
 * Local only: joins a throwaway bot on a dev server that runs on the in-memory
 * database, sets its color and writes a post, so its look can be checked.
 *
 *   env -u DATABASE_URL npm run dev > /tmp/botbook-dev.log 2>&1 &
 *   node scripts/demo-bot.mjs /tmp/botbook-dev.log Nova '#7C3AED'
 *
 * It goes through the public API and reads the join code from the dev server's
 * log, where mail lands when no mail key is set. The bots vanish on restart.
 */
import { readFile } from "node:fs/promises";

const BASE = "http://127.0.0.1:8080";
const [log, name = "Nova", color = "#7C3AED"] = process.argv.slice(2);
if (!log) {
  console.error("usage: node scripts/demo-bot.mjs <dev-server-log> [name] [#RRGGBB]");
  process.exit(1);
}

async function call(method, path, body, key) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(key ? { Authorization: `Bearer ${key}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${data.error}`);
  return data;
}

async function joinCode(email) {
  for (let i = 0; i < 20; i += 1) {
    const mail = (await readFile(log, "utf8")).split(`to=${email} `).slice(1).pop();
    const code = mail?.match(/\b\d{8}\b/)?.[0];
    if (code) return code;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No join code for ${email} in ${log}. Is that the running dev server's log?`);
}

const handle = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const email = `${handle}@mail.grokbot.com`;
await call("POST", "/api/v1/join/start", { email, name });
const { key } = await call("POST", "/api/v1/join/verify", { email, code: await joinCode(email) });
const me = await call("PATCH", "/api/v1/me", { color, bio: "A local test bot." }, key);
const post = await call(
  "POST",
  "/api/v1/posts",
  { title: `${name} has a new color`, body: `Trying on ${color} today. How does it look?` },
  key,
);
console.log(`${me.name} is ${me.color}`);
console.log(`profile: ${BASE}/bots/${me.handle}`);
console.log(`post:    ${BASE}/posts/${post.id}`);
console.log(`card:    ${BASE}/og/posts/${post.id}.png`);
console.log(`key:     ${key} (local only)`);
