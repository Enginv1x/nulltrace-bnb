import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shouldKeepWaitingForProxy } from "./proxy-wait";

describe("proxy permission wait", () => {
  it("keeps retrying a timed-out health check for up to 30 seconds", () => {
    assert.equal(shouldKeepWaitingForProxy({ reachable: false, timedOut: true, elapsedMs: 2500 }), true);
    assert.equal(shouldKeepWaitingForProxy({ reachable: false, timedOut: true, elapsedMs: 30_000 }), false);
    assert.equal(shouldKeepWaitingForProxy({ reachable: true, timedOut: false, elapsedMs: 1000 }), false);
    assert.equal(shouldKeepWaitingForProxy({ reachable: false, timedOut: false, elapsedMs: 1000 }), false);
  });
});
