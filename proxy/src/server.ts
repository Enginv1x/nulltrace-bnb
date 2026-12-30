import http from "node:http";
import { DEFAULT_HOST } from "./constants.js";
import { forwardJsonRpc, type ForwarderOptions } from "./forwarder.js";
import { ClearnetLeakError, guardedDirectFetch } from "./leak-guard.js";
import { formatFlowLog, type LogSink } from "./logger.js";
import type { FlowLogEntry } from "./types.js";

export interface ProxyServerOptions extends ForwarderOptions {
  host?: string;
  port: number;
}

export function createProxyServer(options: ProxyServerOptions): http.Server {
  const host = options.host ?? DEFAULT_HOST;
  let rpcRequests = 0;

  return http.createServer(async (req, res) => {
    setCors(res);

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === "GET" && (req.url === "/health" || req.url === "/")) {
      const state = await options.getTunnelState().catch(() => ({ state: "unknown" as const }));
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          ok: true,
          service: "nulltrace-proxy",
          rpc: options.rpcUrl,
          tunnel: state,
          failClosed: true,
          rpcRequests,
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

    try {
      const result = await forwardJsonRpc(rawBody, options);
      res.writeHead(result.status, { "content-type": result.contentType });
      res.end(result.body);
    } catch (err) {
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

function setCors(res: http.ServerResponse): void {
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-headers", "content-type");
  res.setHeader("access-control-allow-methods", "GET,POST,OPTIONS");
}
