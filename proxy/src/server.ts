import http from "node:http";
import { DEFAULT_HOST } from "./constants.js";
import { allowedCorsOrigin } from "./cors.js";
import { forwardJsonRpc, type ForwarderOptions } from "./forwarder.js";
import { ClearnetLeakError, guardedDirectFetch } from "./leak-guard.js";
import { answerLocalJsonRpc } from "./local-rpc.js";
import { formatFlowLog, type LogSink } from "./logger.js";
import { recentRpcRequests, recordRpcPayload, sawMarker } from "./request-log.js";
import { lastSuccessAgeMs, noteMixnetStart, noteMixnetSuccess, noteMixnetTimeout, reportedTunnelState } from "./watchdog.js";
import type { FlowLogEntry } from "./types.js";

export interface ProxyServerOptions extends ForwarderOptions {
  host?: string;
  port: number;
}

export function createProxyServer(options: ProxyServerOptions): http.Server {
  const host = options.host ?? DEFAULT_HOST;
  let rpcRequests = 0;

  return http.createServer(async (req, res) => {
    setCors(req, res);

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === "GET" && (req.url === "/health" || req.url === "/" || req.url?.startsWith("/health?"))) {
      const mixState = await readTunnelStateSoon(options.getTunnelState);
      const tunnel = reportedTunnelState(mixState.state);
      const marker = markerFromUrl(req.url);
      const summary: Record<string, unknown> = {
        ok: true,
        tunnel,
        reconnecting: tunnel !== "ready",
        lastSuccessAgeMs: lastSuccessAgeMs(),
        rpcRequests,
      };
      if (marker) summary.sawMarker = sawMarker(marker);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          ...summary,
          service: "nulltrace-proxy",
          rpc: options.rpcUrl,
          failClosed: true,
          recent: recentRpcRequests(20),
        }),
      );
      return;
    }

    if (req.method !== "POST") {
      res.writeHead(405, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "POST JSON-RPC only" }));
      return;
    }

    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const rawBody = Buffer.concat(chunks).toString("utf8");
    rpcRequests += 1;
    recordRpcPayload(rawBody);

    const localBody = answerLocalJsonRpc(rawBody);
    if (localBody) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(localBody);
      return;
    }

    noteMixnetStart();
    try {
      const result = await forwardJsonRpc(rawBody, options);
      if (result.status >= 500) noteMixnetTimeout();
      else noteMixnetSuccess();
      res.writeHead(result.status, { "content-type": result.contentType });
      res.end(result.body);
    } catch (err) {
      noteMixnetTimeout();
      const message = err instanceof Error ? err.message : "proxy error";
      res.writeHead(502, { "content-type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32000, message } }));
    }
  }).listen(options.port, host);
}

export async function simulateClearnetLeak(rpcUrl: string, log: LogSink): Promise<never> {
  const started = Date.now();
  try {
    await guardedDirectFetch(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
    });
    throw new Error("leak guard failed to block direct RPC");
  } catch (err) {
    const host = (() => {
      try {
        return new URL(rpcUrl).host;
      } catch {
        return rpcUrl;
      }
    })();
    const entry: FlowLogEntry = {
      timestamp: new Date().toISOString(),
      method: "eth_chainId",
      host,
      transport: "BLOCKED LEAK",
      latencyMs: Date.now() - started,
      tunnelState: "unknown",
      ok: false,
      detail: err instanceof ClearnetLeakError ? err.message : "blocked",
    };
    log(formatFlowLog(entry), entry);
    throw err;
  }
}

function setCors(req: http.IncomingMessage, res: http.ServerResponse): void {
  const origin = allowedCorsOrigin(typeof req.headers.origin === "string" ? req.headers.origin : undefined);
  if (origin) {
    res.setHeader("access-control-allow-origin", origin);
    res.setHeader("vary", "Origin");
  }
  res.setHeader("access-control-allow-headers", "content-type");
  res.setHeader("access-control-allow-methods", "GET,POST,OPTIONS");
  if (req.method === "OPTIONS" || req.headers["access-control-request-private-network"] === "true") {
    res.setHeader("access-control-allow-private-network", "true");
  }
}

async function readTunnelStateSoon(
  getTunnelState: ProxyServerOptions["getTunnelState"],
): Promise<{ state: string }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      getTunnelState().catch(() => ({ state: "unknown" })),
      new Promise<{ state: string }>((resolve) => {
        timer = setTimeout(() => resolve({ state: "connecting" }), 400);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function markerFromUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const marker = new URL(url, "http://127.0.0.1").searchParams.get("marker");
    return marker && marker.trim() ? marker.trim() : null;
  } catch {
    return null;
  }
}
