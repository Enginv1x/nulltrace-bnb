import { parseJsonRpcPayload } from "./jsonrpc.js";
import type { JsonRpcRequest } from "./types.js";

const LOCAL_RESULTS: Record<string, string> = {
  eth_chainId: "0x61",
  net_version: "97",
};

export function answerLocalJsonRpc(rawBody: string): string | null {
  let payload: JsonRpcRequest | JsonRpcRequest[];
  try {
    payload = parseJsonRpcPayload(rawBody);
  } catch {
    return null;
  }

  if (Array.isArray(payload)) {
    if (payload.length === 0 || payload.some((item) => localResult(item.method) == null)) return null;
    return JSON.stringify(payload.map((item) => localResponse(item)));
  }

  if (localResult(payload.method) == null) return null;
  return JSON.stringify(localResponse(payload));
}

function localResponse(item: JsonRpcRequest) {
  return {
    jsonrpc: "2.0" as const,
    id: item.id ?? null,
    result: localResult(item.method),
  };
}

function localResult(method: string | undefined): string | null {
  if (!method) return null;
  return LOCAL_RESULTS[method] ?? null;
}
