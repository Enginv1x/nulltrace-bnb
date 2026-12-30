import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FlowEvent } from "./flow-log";
import { sessionStats } from "./session-stats";

function rpc(method: string, latencyMs: number, timestamp: string): FlowEvent {
  return {
    id: `${method}-${timestamp}`,
    timestamp,
    method,
    host: "bsc-testnet-rpc.publicnode.com",
    transport: "NYM MIXNET",
    exitIp: "203.0.113.10",
    latencyMs,
  };
}

describe("sessionStats", () => {
  it("keeps the first RPC as cold start and scores only later warm samples", () => {
    const flows = [
      rpc("eth_blockNumber", 700, "2026-12-30T19:00:06.000Z"),
      rpc("eth_blockNumber", 800, "2026-12-30T19:00:05.000Z"),
      rpc("eth_call", 900, "2026-12-30T19:00:04.000Z"),
      rpc("eth_getBalance", 850, "2026-12-30T19:00:03.000Z"),
      rpc("eth_blockNumber", 750, "2026-12-30T19:00:02.000Z"),
      rpc("eth_chainId", 18000, "2026-12-30T19:00:01.000Z"),
    ];
    const stats = sessionStats(flows);
    assert.equal(stats.coldStartMs, 18000);
    assert.equal(stats.warmSampleCount, 5);
    assert.equal(stats.p50Ms, 800);
    assert.equal(stats.p95Ms, 900);
    assert.equal(stats.flowsCovered, 4);
  });
});
