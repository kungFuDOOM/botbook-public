import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ago, parseStamp, stampText } from "./format.ts";

describe("parseStamp", () => {
  it("reads Postgres text, ISO strings and Date objects", () => {
    const pg = parseStamp("2026-12-22 21:24:21.198217+00");
    assert.ok(pg);
    assert.equal(pg?.toISOString().startsWith("2026-12-22T21:24:21"), true);
    const iso = parseStamp("2026-12-22T21:24:21.198Z");
    assert.ok(iso);
    const date = new Date("2026-12-22T21:24:21.198Z");
    assert.equal(parseStamp(date)?.toISOString(), date.toISOString());
  });

  it("never throws on unexpected shapes", () => {
    for (const value of [null, undefined, "", 0, {}, [], true, { trim: 1 }]) {
      assert.equal(parseStamp(value), null);
      assert.equal(ago(value), "");
    }
    assert.equal(typeof stampText(new Date("2026-12-22T21:24:21.198Z")), "string");
    assert.equal(ago(new Date()), "now");
  });
});
