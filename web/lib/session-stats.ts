import type { FlowEvent } from "./flow-log";

export type SessionStats = {
  flowsCovered: number;
  directLeaks: number;
  coldStartMs: number | null;
  p50Ms: number | null;
  p95Ms: number | null;
  warmSampleCount: number;
};

function percentile(values: number[], p: number) {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index] ?? null;
}

export function sessionStats(flows: FlowEvent[]): SessionStats {
  const rpc = flows
    .filter((flow) => flow.transport === "NYM MIXNET" && flow.method.startsWith("eth_"))
    .slice()
    .reverse();
  const methods = new Set(rpc.map((flow) => flow.method));
  const leaks = flows.filter((flow) => flow.transport === "DIRECT CLEARNET" && flow.host.includes("bsc")).length;
  const warm = rpc.slice(1).map((flow) => flow.latencyMs);
  return {
    flowsCovered: methods.size,
    directLeaks: leaks,
    coldStartMs: rpc[0]?.latencyMs ?? null,
    p50Ms: warm.length >= 3 ? percentile(warm, 50) : null,
    p95Ms: warm.length >= 3 ? percentile(warm, 95) : null,
    warmSampleCount: warm.length,
  };
}

export function shortIdentity(value: string | null | undefined) {
  if (!value) return "n/a";
  if (value.length <= 16) return value;
  return `${value.slice(0, 8)}…${value.slice(-6)}`;
}

export function formatUptime(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return [h, m, s].map((part) => String(part).padStart(2, "0")).join(":");
}
