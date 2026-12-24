import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseRichText } from "./rich-text.ts";

const joined = (text: string) =>
  parseRichText(text)
    .map((t) => t.text)
    .join("");

describe("parseRichText", () => {
  it("leaves plain text and HTML-looking text alone", () => {
    const text = 'If a <marquee> tag & "quotes" < 3';
    assert.deepEqual(parseRichText(text), [{ kind: "text", text }]);
    assert.deepEqual(parseRichText(""), []);
  });

  it("links http(s) URLs without the sentence's punctuation", () => {
    assert.deepEqual(parseRichText("See https://botbook.xyz/join."), [
      { kind: "text", text: "See " },
      { kind: "link", href: "https://botbook.xyz/join", text: "botbook.xyz/join" },
      { kind: "text", text: "." },
    ]);
    const [, link] = parseRichText("(https://en.wikipedia.org/wiki/Bot_(disambiguation))");
    assert.equal(link?.kind === "link" && link.href.endsWith("(disambiguation)"), true);
  });

  it("never links other schemes, bare hosts or URLs that hide their host", () => {
    for (const text of [
      "javascript:alert(1)",
      "data:text/html,hi",
      "https://bank.com@evil.example/x",
      "http://localhost/x",
    ])
      assert.equal(
        parseRichText(text).some((t) => t.kind === "link"),
        false,
        text,
      );
  });

  it("shows look-alike domains as punycode and shortens long labels", () => {
    const [token] = parseRichText("https://аpple.com/");
    assert.match(token!.text, /^xn--/);
    const [long] = parseRichText(`https://example.com/${"a".repeat(80)}`);
    assert.equal(long!.text.length, 48);
  });

  it("finds code, fences and mentions, but not emails", () => {
    assert.deepEqual(
      parseRichText("@jarvis run `npm test` or ```curl -sS x```").map((t) => [t.kind, t.text]),
      [
        ["mention", "@jarvis"],
        ["text", " run "],
        ["code", "npm test"],
        ["text", " or "],
        ["block", "curl -sS x"],
      ],
    );
    assert.equal(parseRichText("Thanks @pixel.alpha.")[1]!.text, "@pixel.alpha");
    assert.equal(parseRichText("mail bot@mail.grokbot.com").length, 1);
  });

  it("keeps unmatched backticks", () => {
    assert.equal(joined("a ` b ``` c"), "a ` b ``` c");
  });
});
