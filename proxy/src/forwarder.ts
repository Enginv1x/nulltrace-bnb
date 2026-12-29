import { failClosedBody, extractMethods, hostFromUrl, parseJsonRpcPayload } from "./jsonrpc.js";
import { assertMixnetOnly } from "./leak-guard.js";
import { formatFlowLog, type LogSink } from "./logger.js";
import type { FlowLogEntry, MixFetchLike, TunnelState } from "./types.js";

export interface ForwarderOptions {
  rpcUrl: string;
  mixFetch: MixFetchLike;
  getTunnelState: () => Promise<TunnelState>;
  log: LogSink;
  now?: () => number;
}

export interface ForwardResult {
  status: number;
  body: string;
  contentType: string;
}

export async function forwardJsonRpc(rawBody: string, options: ForwarderOptions): Promise<ForwardResult> {
  assertMixnetOnly(typeof options.mixFetch === "function");

  const started = (options.now ?? Date.now)();
  const host = hostFromUrl(options.rpcUrl);
  let methods = ["unknown"];
  try {
    methods = extractMethods(parseJsonRpcPayload(rawBody));
  } catch {
    const body = failClosedBody(rawBody, "invalid JSON-RPC payload");
    await emitLog(options, methods.join(","), started, false, "invalid JSON-RPC payload");
    return { status: 400, body, contentType: "application/json" };
  }

  const methodLabel = methods.join(",");

  try {
    const response = await options.mixFetch(options.rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: rawBody,
    });
    const body = await response.text();
    await emitLog(options, methodLabel, started, response.ok, response.ok ? undefined : `upstream ${response.status}`);
    return {
      status: response.status,
      body,
      contentType: response.headers.get("content-type") ?? "application/json",
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "mixnet forward failed";
    await emitLog(options, methodLabel, started, false, `fail-closed: ${message}`);
    return {
      status: 502,
      body: failClosedBody(rawBody, `Nym mixnet forward failed (fail-closed, no clearnet fallback): ${message}`),
      contentType: "application/json",
    };
  }

  async function emitLog(
    opts: ForwarderOptions,
    method: string,
    startMs: number,
    ok: boolean,
    detail?: string,
  ): Promise<void> {
    let tunnelState: FlowLogEntry["tunnelState"] = "unknown";
    try {
      tunnelState = (await opts.getTunnelState()).state;
    } catch {
      tunnelState = "unknown";
    }
    const entry: FlowLogEntry = {
      timestamp: new Date().toISOString(),
      method,
      host,
      transport: "NYM MIXNET",
      latencyMs: Math.max(0, Math.round((opts.now ?? Date.now)() - startMs)),
      tunnelState,
      ok,
      detail,
    };
    opts.log(formatFlowLog(entry), entry);
  }
}
