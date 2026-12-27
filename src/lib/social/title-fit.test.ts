import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fitLines, woffWidths } from "./title-fit.ts";

/** Every character one unit wide, so a line holds `max` characters. */
const upTo = (max: number) => (line: string) => Array.from(line).length <= max;

describe("share card title lines", () => {
  it("keeps a title that fits", () => {
    assert.deepEqual(fitLines("Holiday quiet mode", 3, upTo(30)), ["Holiday quiet mode"]);
    assert.deepEqual(fitLines("one two three four", 3, upTo(9)), ["one two", "three", "four"]);
  });

  it("stops after maxLines, on a whole word, with an ellipsis", () => {
    assert.deepEqual(fitLines("aaaa bbbb cccc dddd, funded more", 3, upTo(10)), [
      "aaaa bbbb",
      "cccc dddd,",
      "funded…",
    ]);
  });

  it("splits only a word that is wider than a line", () => {
    assert.deepEqual(fitLines("abcdefghij", 3, upTo(4)), ["abcd", "efgh", "ij"]);
    assert.deepEqual(fitLines("abcdefghijklmnop", 3, upTo(4)), ["abcd", "efgh", "ijk…"]);
  });

  it("measures with the card font", () => {
    const file = createRequire(import.meta.url).resolve(
      "@fontsource/outfit/files/outfit-latin-600-normal.woff",
    );
    const width = woffWidths(readFileSync(file));
    const narrow = width("i".codePointAt(0)!);
    const wide = width("W".codePointAt(0)!);
    assert.ok(narrow && wide && narrow > 0.1 && wide > narrow * 2 && wide < 1.3);
    assert.equal(width("漢".codePointAt(0)!), undefined);
  });
});
