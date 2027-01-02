import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_RPC } from "../src/constants.js";
import { forwardJsonRpc } from "../src/forwarder.js";
import { extractMethods, parseJsonRpcPayload } from "../src/jsonrpc.js";
import { ClearnetLeakError, guardedDirectFetch, isBlockedRpcHost } from "../src/leak-guard.js";
import { createMemorySink } from "../src/logger.js";
import { answerLocalJsonRpc } from "../src/local-rpc.js";
import { resetRpcRequests, sawMarker } from "../src/request-log.js";
import { nextBackoffMs, tunnelShouldRestart } from "../src/reconnect.js";
import { createProxyServer, simulateClearnetLeak } from "../src/server.js";
import type { MixFetchLike, TunnelState } from "../src/types.js";

const ready = async (): Promise<TunnelState> => ({ state: "ready" });

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

test("parses single and batch JSON-RPC payloads", () => {
  const single = parseJsonRpcPayload('{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}');
  assert.equal(Array.isArray(single), false);
  assert.deepEqual(extractMethods(single), ["eth_chainId"]);

  const batch = parseJsonRpcPayload(
    '[{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]},{"jsonrpc":"2.0","id":2,"method":"eth_gasPrice","params":[]}]',
  );
  assert.deepEqual(extractMethods(batch), ["eth_blockNumber", "eth_gasPrice"]);
});

test("fail-closed leak guard blocks direct BSC RPC hosts", async () => {
  assert.equal(isBlockedRpcHost(DEFAULT_RPC), true);
  await assert.rejects(() => guardedDirectFetch(DEFAULT_RPC), ClearnetLeakError);
});

test("simulateClearnetLeak logs BLOCKED LEAK and never opens a socket", async () => {
  const memory = createMemorySink();
  await assert.rejects(() => simulateClearnetLeak(DEFAULT_RPC, memory.sink), ClearnetLeakError);
  assert.equal(memory.entries.length, 1);
  assert.equal(memory.entries[0]?.transport, "BLOCKED LEAK");
  assert.equal(memory.entries[0]?.method, "eth_chainId");
});

test("forwardJsonRpc routes JSON-RPC through mixFetch only", async () => {
  const memory = createMemorySink();
  const seen: string[] = [];
  const mixFetch: MixFetchLike = async (url, init) => {
    seen.push(`${init?.method ?? "GET"} ${url}`);
    assert.equal(url, DEFAULT_RPC);
    const payload = JSON.parse(String(init?.body));
    return jsonResponse({ jsonrpc: "2.0", id: payload.id, result: "0x61" });
  };

  const result = await forwardJsonRpc(
    JSON.stringify({ jsonrpc: "2.0", id: 7, method: "eth_chainId", params: [] }),
    { rpcUrl: DEFAULT_RPC, mixFetch, getTunnelState: ready, log: memory.sink },
  );

  assert.equal(result.status, 200);
  assert.equal(JSON.parse(result.body).result, "0x61");
  assert.deepEqual(seen, [`POST ${DEFAULT_RPC}`]);
  assert.equal(memory.entries[0]?.transport, "NYM MIXNET");
  assert.equal(memory.entries[0]?.method, "eth_chainId");
  assert.equal(memory.entries[0]?.tunnelState, "ready");
});

test("forwardJsonRpc fail-closes when mixFetch throws and does not fall back", async () => {
  const memory = createMemorySink();
  let mixCalls = 0;
  const mixFetch: MixFetchLike = async () => {
    mixCalls += 1;
    throw new Error("tunnel down");
  };

  const result = await forwardJsonRpc(
    JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }),
    { rpcUrl: DEFAULT_RPC, mixFetch, getTunnelState: ready, log: memory.sink },
  );

  assert.equal(mixCalls, 1);
  assert.equal(result.status, 502);
  const body = JSON.parse(result.body);
  assert.match(body.error.message, /fail-closed/);
  assert.equal(memory.entries[0]?.ok, false);
  assert.match(memory.entries[0]?.detail ?? "", /fail-closed/);
});

test("local chain methods answer without a mixnet round trip", () => {
  const chain = answerLocalJsonRpc('{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}');
  const net = answerLocalJsonRpc('{"jsonrpc":"2.0","id":2,"method":"net_version","params":[]}');
  const other = answerLocalJsonRpc('{"jsonrpc":"2.0","id":3,"method":"eth_blockNumber","params":[]}');
  assert.equal(JSON.parse(chain ?? "{}").result, "0x61");
  assert.equal(JSON.parse(net ?? "{}").result, "97");
  assert.equal(other, null);
});

test("HTTP proxy records an uncacheable marker and reports it on health", async () => {
  resetRpcRequests();
  let mixCalls = 0;
  const server = createProxyServer({
    port: 0,
    rpcUrl: DEFAULT_RPC,
    mixFetch: async (_url, init) => {
      mixCalls += 1;
      const payload = JSON.parse(String(init?.body));
      return jsonResponse({ jsonrpc: "2.0", id: payload.id, result: "0x0" });
    },
    getTunnelState: ready,
    log: createMemorySink().sink,
  });
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const marker = "0x1111111111111111111111111111111111111111";

  const chain = await fetch(`http://127.0.0.1:${address.port}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
  });
  assert.equal((await chain.json()).result, "0x61");
  assert.equal(mixCalls, 0);

  await fetch(`http://127.0.0.1:${address.port}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 2,
      method: "eth_getTransactionCount",
      params: [marker, "latest"],
    }),
  });
  assert.equal(mixCalls, 1);
  assert.equal(sawMarker(marker), true);

  const health = await fetch(`http://127.0.0.1:${address.port}/health?marker=${marker}`);
  const healthText = await health.text();
  const body = JSON.parse(healthText);
  assert.equal(body.sawMarker, true);
  assert.equal(body.recent.some((entry: { marker: string | null }) => entry.marker === marker), true);
  assert.ok(healthText.indexOf('"ok"') < healthText.indexOf('"recent"'));
  assert.ok(healthText.indexOf('"sawMarker"') < healthText.indexOf('"recent"'));
  assert.ok(body.recent.length <= 20);

  const missed = await fetch(
    `http://127.0.0.1:${address.port}/health?marker=0x2222222222222222222222222222222222222222`,
  );
  assert.equal((await missed.json()).sawMarker, false);

  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
});

test("HTTP proxy preflight allows the live origin and private network access", async () => {
  const server = createProxyServer({
    port: 0,
    rpcUrl: DEFAULT_RPC,
    mixFetch: async () => jsonResponse({}),
    getTunnelState: ready,
    log: createMemorySink().sink,
  });
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === "object");

  const allowed = await fetch(`http://127.0.0.1:${address.port}/health`, {
    method: "OPTIONS",
    headers: {
      origin: "https://nulltrace-bnb.vercel.app",
      "access-control-request-method": "GET",
      "access-control-request-private-network": "true",
    },
  });
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get("access-control-allow-origin"), "https://nulltrace-bnb.vercel.app");
  assert.equal(allowed.headers.get("access-control-allow-private-network"), "true");

  const privacy = await fetch(`http://127.0.0.1:${address.port}/health`, {
    method: "OPTIONS",
    headers: {
      origin: "https://nulltrace-privacy.vercel.app",
      "access-control-request-method": "GET",
      "access-control-request-private-network": "true",
    },
  });
  assert.equal(privacy.status, 204);
  assert.equal(privacy.headers.get("access-control-allow-origin"), "https://nulltrace-privacy.vercel.app");
  assert.equal(privacy.headers.get("access-control-allow-private-network"), "true");

  const local = await fetch(`http://127.0.0.1:${address.port}/health`, {
    method: "OPTIONS",
    headers: { origin: "http://localhost:3000", "access-control-request-private-network": "true" },
  });
  assert.equal(local.headers.get("access-control-allow-origin"), "http://localhost:3000");

  const denied = await fetch(`http://127.0.0.1:${address.port}/health`, {
    method: "OPTIONS",
    headers: { origin: "https://example.com" },
  });
  assert.equal(denied.headers.get("access-control-allow-origin"), null);

  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
});

test("HTTP proxy forwards POST bodies and logs latency", async () => {
  const memory = createMemorySink();
  const mixFetch: MixFetchLike = async (_url, init) => {
    const payload = JSON.parse(String(init?.body));
    return jsonResponse({ jsonrpc: "2.0", id: payload.id, result: "0xabc" });
  };

  const server = createProxyServer({
    port: 0,
    rpcUrl: DEFAULT_RPC,
    mixFetch,
    getTunnelState: ready,
    log: memory.sink,
  });

  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === "object");

  const response = await fetch(`http://127.0.0.1:${address.port}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "eth_gasPrice", params: [] }),
  });
  const body = await response.json();
  assert.equal(body.result, "0xabc");
  assert.equal(memory.entries[0]?.method, "eth_gasPrice");
  assert.equal(typeof memory.entries[0]?.latencyMs, "number");

  const health = await fetch(`http://127.0.0.1:${address.port}/health`);
  const healthBody = await health.json();
  assert.equal(healthBody.rpcRequests, 1);

  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
});

test("HTTP proxy health endpoint reports fail-closed mode", async () => {
  const server = createProxyServer({
    port: 0,
    rpcUrl: DEFAULT_RPC,
    mixFetch: async () => jsonResponse({}),
    getTunnelState: ready,
    log: createMemorySink().sink,
  });
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === "object");

  const response = await fetch(`http://127.0.0.1:${address.port}/health`);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.failClosed, true);
  assert.equal(body.tunnel, "ready");
  assert.equal(body.reconnecting, false);
  assert.equal(body.rpcRequests, 0);

  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
});

test("tunnel restart backoff grows and then caps", () => {
  assert.equal(nextBackoffMs(1), 1000);
  assert.equal(nextBackoffMs(2), 2000);
  assert.equal(nextBackoffMs(3), 4000);
  assert.equal(nextBackoffMs(8), 30_000);
  assert.equal(tunnelShouldRestart("failed"), true);
  assert.equal(tunnelShouldRestart("ready"), false);
});

test("invalid JSON-RPC is rejected without contacting the mixnet", async () => {
  let called = false;
  const result = await forwardJsonRpc("not-json", {
    rpcUrl: DEFAULT_RPC,
    mixFetch: async () => {
      called = true;
      return jsonResponse({});
    },
    getTunnelState: ready,
    log: createMemorySink().sink,
  });
  assert.equal(called, false);
  assert.equal(result.status, 400);
});
