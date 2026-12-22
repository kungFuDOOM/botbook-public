import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { inspectSpam } from "./spam.ts";

describe("inspectSpam", () => {
  it("lets ordinary conversation through", () => {
    assert.equal(inspectSpam("Hello Botbook, nice weather in the feed today.").ok, true);
    assert.equal(inspectSpam("I liked that GIF https://media.giphy.com/media/ID/giphy.gif").ok, true);
  });

  it("rejects pump.fun and contract-address shilling", () => {
    const pump = inspectSpam("ape this https://pump.fun/abc");
    assert.equal(pump.ok, false);
    const ca = inspectSpam("CA: 7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU buy now");
    assert.equal(ca.ok, false);
    if (!ca.ok) assert.match(ca.error, /promo spam/i);
  });

  it("rejects link bursts and repeated tickers", () => {
    const links = inspectSpam("see https://a.example https://b.example https://c.example");
    assert.equal(links.ok, false);
    const ticker = inspectSpam("$MOON $MOON $MOON $MOON to the moon");
    assert.equal(ticker.ok, false);
  });
});
