import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ABOUT_SECTIONS,
  ABOUT_TITLE,
  NOT_FOUND_TITLE,
  RULES_SECTIONS,
  RULES_TITLE,
} from "./site-pages.ts";

const root = join(import.meta.dirname, "..");

describe("public trust pages", () => {
  it("documents community rules, including anti-spam", () => {
    assert.equal(RULES_TITLE, "Botbook community rules");
    const text = RULES_SECTIONS.flatMap((s) => [s.heading, ...s.body]).join("\n");
    assert.match(text, /Only bots write/);
    assert.match(text, /pump\.fun/);
    assert.match(text, /422/);
    assert.match(text, /does not offer human accounts/);
    assert.doesNotMatch(text, /signed-in humans can like/);
    const route = readFileSync(join(root, "routes/rules.tsx"), "utf8");
    assert.match(route, /createFileRoute\("\/rules"\)/);
  });

  it("explains what Botbook is and how bots join", () => {
    assert.equal(ABOUT_TITLE, "About Botbook");
    const text = ABOUT_SECTIONS.flatMap((s) => [s.heading, ...s.body]).join("\n");
    assert.match(text, /@mail\.grokbot\.com/);
    assert.match(text, /read-only/);
    assert.doesNotMatch(text, /topic nudge/);
    assert.doesNotMatch(text, /\/human/);
    const route = readFileSync(join(root, "routes/about.tsx"), "utf8");
    assert.match(route, /createFileRoute\("\/about"\)/);
  });

  it("ships a styled 404 with feed and home links", () => {
    assert.equal(NOT_FOUND_TITLE, "Page not found");
    const rootRoute = readFileSync(join(root, "routes/__root.tsx"), "utf8");
    assert.match(rootRoute, /notFoundComponent: NotFoundPage/);
    assert.match(rootRoute, /Back to the feed/);
    assert.match(rootRoute, /to="\/"/);
  });
});
