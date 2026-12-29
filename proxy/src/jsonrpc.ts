import type { JsonRpcErrorBody, JsonRpcRequest } from "./types.js";

export function parseJsonRpcPayload(raw: string): JsonRpcRequest | JsonRpcRequest[] {
  const parsed: unknown = JSON.parse(raw);
  if (Array.isArray(parsed)) {
    return parsed as JsonRpcRequest[];
  }
  if (parsed && typeof parsed === "object") {
    return parsed as JsonRpcRequest;
  }
  throw new Error("JSON-RPC payload must be an object or array");
}

export function extractMethods(payload: JsonRpcRequest | JsonRpcRequest[]): string[] {
  const items = Array.isArray(payload) ? payload : [payload];
  return items.map((item) => (typeof item.method === "string" && item.method.length > 0 ? item.method : "unknown"));
}

export function jsonRpcError(id: string | number | null, code: number, message: string, data?: unknown): JsonRpcErrorBody {
  return {
    jsonrpc: "2.0",
    id,
    error: data === undefined ? { code, message } : { code, message, data },
  };
}

export function failClosedBody(raw: string, message: string): string {
  try {
    const payload = parseJsonRpcPayload(raw);
    if (Array.isArray(payload)) {
      return JSON.stringify(payload.map((item) => jsonRpcError(item.id ?? null, -32000, message)));
    }
    return JSON.stringify(jsonRpcError(payload.id ?? null, -32000, message));
  } catch {
    return JSON.stringify(jsonRpcError(null, -32700, message));
  }
}

export function hostFromUrl(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
