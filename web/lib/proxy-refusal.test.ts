import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { proxyRefusalMessage, tunnelNeedsReconnect, writePathMessage } from "./proxy-refusal";

describe("proxy refusal", () => {
  it("names the failure that actually blocked the write", () => {
    assert.match(proxyRefusalMessage("unreachable"), /did not answer/);
    assert.match(proxyRefusalMessage("marker-missing"), /did not see this wallet request/);
    assert.match(proxyRefusalMessage("tunnel-down"), /mixnet is slow/);
    assert.match(proxyRefusalMessage("tunnel-down"), /up to 30 seconds/);
    assert.doesNotMatch(proxyRefusalMessage("marker-missing"), /did not answer/);
  });

  it("treats a non-ready tunnel as reconnecting", () => {
    assert.equal(tunnelNeedsReconnect("ready"), false);
    assert.equal(tunnelNeedsReconnect("failed"), true);
    assert.equal(tunnelNeedsReconnect("connecting"), true);
    assert.equal(tunnelNeedsReconnect("degraded"), true);
    assert.equal(tunnelNeedsReconnect("reconnecting"), true);
  });

  it("does not call a degraded tunnel a missing marker", () => {
    assert.equal(
      writePathMessage({ proxyReachable: true, tunnelState: "degraded", markerSeen: false }),
      proxyRefusalMessage("tunnel-down"),
    );
    assert.equal(
      writePathMessage({ proxyReachable: true, tunnelState: "reconnecting", markerSeen: null }),
      proxyRefusalMessage("tunnel-down"),
    );
    assert.match(
      writePathMessage({ proxyReachable: true, tunnelState: "ready", markerSeen: false }),
      /did not see this wallet request/,
    );
  });
});
