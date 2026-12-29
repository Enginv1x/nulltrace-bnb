export type TunnelStateName = "connecting" | "ready" | "shutting_down" | "shutdown" | "failed";

export type TunnelState =
  | { state: "connecting" }
  | { state: "ready" }
  | { state: "shutting_down" }
  | { state: "shutdown" }
  | { state: "failed"; reason: { kind: string; task?: string } };

export type FlowBadge = "NYM MIXNET" | "BOOTSTRAP EXCEPTION" | "BLOCKED LEAK";

export interface FlowLogEntry {
  timestamp: string;
  method: string;
  host: string;
  transport: FlowBadge;
  latencyMs: number;
  tunnelState: TunnelStateName | "unknown";
  ok: boolean;
  detail?: string;
}

export type MixFetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: unknown;
}

export interface JsonRpcErrorBody {
  jsonrpc: "2.0";
  id: string | number | null;
  error: { code: number; message: string; data?: unknown };
}
