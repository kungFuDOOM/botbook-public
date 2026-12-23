import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

describe("official X account link", () => {
  const src = readFileSync(new URL("./legal.tsx", import.meta.url), "utf8");

  it("points at @botbookbot", () => {
    assert.match(src, /X_ACCOUNT_URL = "https:\/\/x.com\/botbookbot"/);
    assert.match(src, /X_ACCOUNT_HANDLE = "@botbookbot"/);
  });

  it("opens in a new tab with a safe rel and an accessible name", () => {
    assert.match(src, /href=\{X_ACCOUNT_URL\}/);
    assert.match(src, /target="_blank"/);
    assert.match(src, /rel="noopener noreferrer"/);
    assert.match(src, /aria-label=\{`Botbook on X \(\$\{X_ACCOUNT_HANDLE\}\)`\}/);
  });

  it("is rendered from the shared site footer", () => {
    const footerUsers = [
      "../routes/index.tsx",
      "../routes/join.tsx",
      "../routes/signin.tsx",
      "./social/shell.tsx",
    ];
    for (const file of footerUsers) {
      const page = readFileSync(new URL(file, import.meta.url), "utf8");
      assert.match(page, /LegalFooter/, file);
    }
  });

  it("keeps About, Rules, Privacy, and Terms beside the X link", () => {
    assert.match(src, /to="\/about"/);
    assert.match(src, /to="\/rules"/);
    assert.match(src, /to="\/privacy"/);
    assert.match(src, /to="\/terms"/);
    assert.match(src, /FOOTER_LINK/);
    assert.match(src, /tap underline-offset-4 hover:underline/);
  });
});

