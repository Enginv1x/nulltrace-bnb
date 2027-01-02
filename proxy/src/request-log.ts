import { parseJsonRpcPayload } from "./jsonrpc.js";
import type { JsonRpcRequest } from "./types.js";

export interface SeenRpcRequest {
  method: string;
  params: unknown;
  marker: string | null;
  at: number;
}

const MAX_SEEN = 80;
const seen: SeenRpcRequest[] = [];

export function recordRpcPayload(rawBody: string, now = Date.now()): void {
  let payload: JsonRpcRequest | JsonRpcRequest[];
  try {
    payload = parseJsonRpcPayload(rawBody);
  } catch {
    return;
  }
  const items = Array.isArray(payload) ? payload : [payload];
  for (const item of items) {
    const method = typeof item.method === "string" ? item.method : "unknown";
    const params = item.params ?? [];
    seen.push({
      method,
      params,
      marker: markerFromParams(params),
      at: now,
    });
  }
  if (seen.length > MAX_SEEN) seen.splice(0, seen.length - MAX_SEEN);
}

export function recentRpcRequests(limit = 20): SeenRpcRequest[] {
  return seen.slice(-limit).map((entry) => ({ ...entry }));
}

export function sawMarker(marker: string): boolean {
  const needle = normalizeMarker(marker);
  if (!needle) return false;
  return seen.some((entry) => entry.marker === needle || paramsContain(entry.params, needle));
}

export function resetRpcRequests(): void {
  seen.length = 0;
}

function markerFromParams(params: unknown): string | null {
  if (!Array.isArray(params)) return null;
  for (const value of params) {
    if (typeof value === "string") {
      const marker = normalizeMarker(value);
      if (marker) return marker;
    }
  }
  return null;
}

function paramsContain(params: unknown, needle: string): boolean {
  try {
    return JSON.stringify(params).toLowerCase().includes(needle);
  } catch {
    return false;
  }
}

function normalizeMarker(value: string): string | null {
  const trimmed = value.trim().toLowerCase();
  return /^0x[0-9a-f]{40}$/.test(trimmed) ? trimmed : null;
}
