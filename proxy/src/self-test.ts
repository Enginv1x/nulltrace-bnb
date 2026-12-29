import { DEFAULT_RPC, IP_ECHO_URL } from "./constants.js";
import { mixFetch, readTunnelState } from "./tunnel.js";

export interface SelfTestResult {
  directIp: string;
  mixnetIp: string;
  ipsDiffer: boolean;
  tunnelState: string;
  calls: Array<{ method: string; latencyMs: number; result: unknown }>;
  latency: { minMs: number; maxMs: number; avgMs: number };
}

async function jsonRpc(method: string, params: unknown[] = [], rpcUrl = DEFAULT_RPC): Promise<{ result: unknown; latencyMs: number }> {
  const started = Date.now();
  const response = await mixFetch(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const payload = (await response.json()) as { result?: unknown; error?: { message?: string } };
  if (payload.error) {
    throw new Error(`${method} failed: ${payload.error.message ?? "unknown error"}`);
  }
  return { result: payload.result, latencyMs: Date.now() - started };
}

export async function runSelfTest(rpcUrl = DEFAULT_RPC): Promise<SelfTestResult> {
  const directRes = await fetch(IP_ECHO_URL);
  const directJson = (await directRes.json()) as { ip: string };

  const mixIpRes = await mixFetch(IP_ECHO_URL);
  const mixIpJson = (await mixIpRes.json()) as { ip: string };

  const methods = ["eth_chainId", "eth_blockNumber", "eth_gasPrice"] as const;
  const calls = [];
  for (const method of methods) {
    const call = await jsonRpc(method, [], rpcUrl);
    calls.push({ method, latencyMs: call.latencyMs, result: call.result });
  }

  const latencies = calls.map((c) => c.latencyMs);
  const tunnel = await readTunnelState();

  return {
    directIp: directJson.ip,
    mixnetIp: mixIpJson.ip,
    ipsDiffer: directJson.ip !== mixIpJson.ip,
    tunnelState: tunnel.state,
    calls,
    latency: {
      minMs: Math.min(...latencies),
      maxMs: Math.max(...latencies),
      avgMs: Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length),
    },
  };
}
