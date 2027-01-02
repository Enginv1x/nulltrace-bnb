import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { proxyRefusalMessage, tunnelNeedsReconnect } from "./proxy-refusal";

describe("proxy refusal", () => {
  it("names the failure that actually blocked the write", () => {
    assert.match(proxyRefusalMessage("unreachable"), /did not answer/);
    assert.match(proxyRefusalMessage("marker-missing"), /did not see this wallet request/);
    assert.match(proxyRefusalMessage("tunnel-down"), /mixnet is slow or reconnecting/);
    assert.doesNotMatch(proxyRefusalMessage("marker-missing"), /did not answer/);
  });

  it("treats a non-ready tunnel as reconnecting", () => {
    assert.equal(tunnelNeedsReconnect("ready"), false);
    assert.equal(tunnelNeedsReconnect("failed"), true);
    assert.equal(tunnelNeedsReconnect("connecting"), true);
  });
});
