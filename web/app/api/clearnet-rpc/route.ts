import { NextResponse } from "next/server";
import { PRIMARY_RPC } from "@/lib/constants";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = await request.text();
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
