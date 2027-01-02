export type ReportedTunnelState = "ready" | "degraded" | "reconnecting";

const TIMEOUT_STREAK = 2;
const STALL_MS = 20_000;

let consecutiveTimeouts = 0;
let lastSuccessAt: number | null = null;
let pending = 0;
let degraded = false;
let readySince: number | null = null;

export function noteMixnetStart(): void {
  pending += 1;
}

export function noteMixnetSuccess(now = Date.now()): void {
  pending = Math.max(0, pending - 1);
  consecutiveTimeouts = 0;
  lastSuccessAt = now;
  degraded = false;
}

export function noteMixnetTimeout(now = Date.now()): void {
  pending = Math.max(0, pending - 1);
  consecutiveTimeouts += 1;
  if (consecutiveTimeouts >= TIMEOUT_STREAK) degraded = true;
  evaluateStall(now);
}

export function evaluateStall(now = Date.now(), tunnelReady = true): void {
  if (!tunnelReady || pending === 0) return;
  const anchor = lastSuccessAt ?? readySince;
  if (anchor != null && now - anchor >= STALL_MS) degraded = true;
}

export function noteTunnelReady(now = Date.now()): void {
  readySince ??= now;
}

export function reportedTunnelState(mixState: string, now = Date.now()): ReportedTunnelState {
  if (mixState === "ready") noteTunnelReady(now);
  evaluateStall(now, mixState === "ready");
  if (degraded) return "degraded";
  if (mixState !== "ready") return "reconnecting";
  return "ready";
}

export function lastSuccessAgeMs(now = Date.now()): number | null {
  if (lastSuccessAt == null) return null;
  return Math.max(0, now - lastSuccessAt);
}

export function watchdogDegraded(): boolean {
  return degraded;
}

export function resetWatchdog(now = Date.now()): void {
  consecutiveTimeouts = 0;
  lastSuccessAt = null;
  pending = 0;
  degraded = false;
  readySince = now;
}
