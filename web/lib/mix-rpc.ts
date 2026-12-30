import { ALL_RPCS, IP_ECHO_URL, PRIMARY_RPC, VIEM_TIMEOUT_MS } from "./constants";
import { hostOf, recordFlow, setKnownExitIp } from "./flow-log";
import { mixFetch } from "./tunnel";

function methodFromBody(body: BodyInit | null | undefined): string {
  if (typeof body !== "string") return "eth_rpc";
  try {
    const parsed = JSON.parse(body) as { method?: string } | Array<{ method?: string }>;
    if (Array.isArray(parsed)) return parsed.map((item) => item.method ?? "unknown").join(",");
    return parsed.method ?? "eth_rpc";
  } catch {
    return "eth_rpc";
  }
}

export async function mixnetFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = input instanceof Request ? input : null;
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  const body = init?.body ?? (request ? await request.clone().text() : undefined);
  const started = performance.now();
  const method = methodFromBody(typeof body === "string" ? body : undefined);

  try {
    const response = await mixFetch(url, {
      method: init?.method ?? request?.method ?? "POST",
      headers: init?.headers ?? request?.headers,
      body,
      signal: init?.signal ?? AbortSignal.timeout(VIEM_TIMEOUT_MS),
    });
    const text = await response.text();
    recordFlow({
      method,
      host: hostOf(url),
      transport: "NYM MIXNET",
      latencyMs: Math.round(performance.now() - started),
      request: typeof body === "string" ? body : undefined,
      response: text,
    });
    return new Response(text, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  } catch (err) {
    recordFlow({
      method,
      host: hostOf(url),
      transport: "NYM MIXNET",
      latencyMs: Math.round(performance.now() - started),
      detail: err instanceof Error ? err.message : "mixnet request failed",
    });
    throw err;
  }
}

export async function mixnetIpLookup(): Promise<string> {
  const started = performance.now();
  try {
    const response = await mixFetch(IP_ECHO_URL);
    const json = (await response.json()) as { ip: string };
    setKnownExitIp(json.ip);
    recordFlow({
      method: "GET ipify",
      host: "api.ipify.org",
      transport: "NYM MIXNET",
      exitIp: json.ip,
      latencyMs: Math.round(performance.now() - started),
      detail: "mixnet IP echo",
    });
    return json.ip;
  } catch (err) {
    recordFlow({
      method: "GET ipify",
      host: "api.ipify.org",
      transport: "NYM MIXNET",
      latencyMs: Math.round(performance.now() - started),
      detail: err instanceof Error ? err.message : "mixnet IP lookup failed",
    });
    throw err;
  }
}

export async function mixnetJsonRpc<T = unknown>(
  method: string,
  params: unknown[] = [],
  rpcUrl: string = PRIMARY_RPC,
  fallback = rpcUrl === PRIMARY_RPC,
): Promise<T> {
  const errors: string[] = [];
  const urls = fallback && rpcUrl === PRIMARY_RPC ? [...ALL_RPCS] : [rpcUrl];

  for (const url of urls) {
    try {
      const response = await mixnetFetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      const payload = (await response.json()) as { result?: T; error?: { message?: string } };
      if (payload.error) throw new Error(payload.error.message ?? `${method} failed`);
      return payload.result as T;
    } catch (err) {
      errors.push(`${url}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  throw new Error(`mixnet RPC failed closed: ${errors.join(" | ")}`);
}

export async function clearnetBenchmarkRpc<T = unknown>(method: string, params: unknown[] = []): Promise<{ result: T; latencyMs: number }> {
  const started = performance.now();
  const response = await fetch("/api/clearnet-rpc", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const payload = (await response.json()) as { result?: T; error?: { message?: string } };
  const latencyMs = Math.round(performance.now() - started);
  recordFlow({
    method,
    host: "origin:/api/clearnet-rpc",
    transport: "DIRECT CLEARNET",
    exitIp: null,
    latencyMs,
    detail: "benchmark baseline via same-origin server fetch; browser-direct BSC RPC stays blocked",
  });
  if (!response.ok || payload.error) {
    throw new Error(payload.error?.message ?? "clearnet benchmark RPC failed");
  }
  return { result: payload.result as T, latencyMs };
}
