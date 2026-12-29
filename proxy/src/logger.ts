import type { FlowLogEntry } from "./types.js";

export type LogSink = (line: string, entry: FlowLogEntry) => void;

export function formatFlowLog(entry: FlowLogEntry): string {
  const status = entry.ok ? "ok" : "err";
  const detail = entry.detail ? ` ${entry.detail}` : "";
  return `[${entry.timestamp}] ${entry.transport} ${entry.method} host=${entry.host} latency=${entry.latencyMs}ms tunnel=${entry.tunnelState} ${status}${detail}`;
}

export function createStdoutSink(): LogSink {
  return (line) => {
    process.stdout.write(`${line}\n`);
  };
}

export function createMemorySink(): { entries: FlowLogEntry[]; sink: LogSink } {
  const entries: FlowLogEntry[] = [];
  return {
    entries,
    sink: (_line, entry) => {
      entries.push(entry);
    },
  };
}
