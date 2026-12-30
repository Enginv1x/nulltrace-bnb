export type FlowTransport = "NYM MIXNET" | "BOOTSTRAP EXCEPTION" | "BLOCKED LEAK" | "DIRECT CLEARNET";

export interface FlowEvent {
  id: string;
  timestamp: string;
  method: string;
  host: string;
  transport: FlowTransport;
  exitIp: string | null;
  latencyMs: number;
  detail?: string;
  request?: string;
  response?: string;
}

type Listener = (events: FlowEvent[]) => void;

const events: FlowEvent[] = [];
const listeners = new Set<Listener>();
let exitIp: string | null = null;

function emit() {
  const snapshot = [...events];
  listeners.forEach((listener) => listener(snapshot));
}

export function setKnownExitIp(ip: string | null) {
  exitIp = ip;
}

export function getKnownExitIp() {
  return exitIp;
}

export function formatUtcTimestamp(iso: string) {
  return `${iso.slice(11, 19)} UTC`;
}

export function recordFlow(partial: Omit<FlowEvent, "id" | "timestamp" | "exitIp"> & { exitIp?: string | null }) {
  const defaultExit = partial.transport === "NYM MIXNET" ? exitIp : null;
  const event: FlowEvent = {
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    timestamp: new Date().toISOString(),
    ...partial,
    exitIp: partial.exitIp !== undefined ? partial.exitIp : defaultExit,
  };
  events.unshift(event);
  if (events.length > 250) events.pop();
  emit();
  return event;
}

export function getFlows() {
  return [...events];
}

export function subscribeFlows(listener: Listener) {
  listeners.add(listener);
  listener([...events]);
  return () => {
    listeners.delete(listener);
  };
}

export function hostOf(url: string) {
  try {
    return new URL(url, typeof window === "undefined" ? "http://localhost" : window.location.href).host;
  } catch {
    return url;
  }
}
