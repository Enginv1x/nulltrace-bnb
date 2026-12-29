import { NextResponse } from "next/server";
import { PRIMARY_RPC } from "@/lib/constants";

export const runtime = "nodejs";

const ALLOWED_METHODS = new Set(["eth_chainId", "eth_blockNumber", "eth_getBalance", "eth_call"]);
const MAX_BODY_BYTES = 8_192;
const MAX_BATCH = 4;

type JsonRpcCall = {
  jsonrpc?: unknown;
  id?: unknown;
  method?: unknown;
  params?: unknown;
};

function rpcError(id: unknown, code: number, message: string, status: number) {
  return NextResponse.json({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }, { status });
}

function asCalls(payload: unknown): JsonRpcCall[] | null {
  if (Array.isArray(payload)) return payload as JsonRpcCall[];
  if (payload && typeof payload === "object") return [payload as JsonRpcCall];
  return null;
}

export async function POST(request: Request) {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return rpcError(null, -32600, "request body too large", 413);
  }

  const body = await request.text();
  if (body.length > MAX_BODY_BYTES) {
    return rpcError(null, -32600, "request body too large", 413);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(body) as unknown;
  } catch {
    return rpcError(null, -32700, "parse error", 400);
  }

  const calls = asCalls(payload);
  if (!calls || calls.length === 0 || calls.length > MAX_BATCH) {
    return rpcError(null, -32600, "invalid JSON-RPC payload", 400);
  }

  for (const call of calls) {
    if (!call || typeof call !== "object" || typeof call.method !== "string") {
      return rpcError(call?.id ?? null, -32600, "invalid JSON-RPC payload", 400);
    }
    if (!ALLOWED_METHODS.has(call.method)) {
      return rpcError(call.id ?? null, -32601, `method ${call.method} is not allowed`, 403);
    }
  }

  try {
    const upstream = await fetch(PRIMARY_RPC, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body,
    });
    const text = await upstream.text();
    return new NextResponse(text, {
      status: upstream.status,
      headers: { "content-type": upstream.headers.get("content-type") ?? "application/json" },
    });
  } catch (err) {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32000, message: err instanceof Error ? err.message : "clearnet RPC failed" } },
      { status: 502 },
    );
  }
}
