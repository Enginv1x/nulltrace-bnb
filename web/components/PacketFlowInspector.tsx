"use client";

import { useEffect, useState } from "react";
import { subscribeFlows, type FlowEvent, type FlowTransport } from "@/lib/flow-log";

const BADGE: Record<FlowTransport, string> = {
  "NYM MIXNET": "bg-mix/15 text-mix",
  "BOOTSTRAP EXCEPTION": "bg-amber/15 text-amber",
  "BLOCKED LEAK": "bg-leak/15 text-leak",
  "DIRECT CLEARNET": "bg-cyan/15 text-cyan",
};

export function PacketFlowInspector() {
  const [flows, setFlows] = useState<FlowEvent[]>([]);

  useEffect(() => subscribeFlows(setFlows), []);

  return (
    <section className="panel overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold">Live Packet-Flow Inspector</h2>
          <p className="font-mono text-[11px] text-mist">Every outbound call observed by the NullTrace guard</p>
        </div>
        <span className="font-mono text-[11px] text-mist">{flows.length} events</span>
      </div>
      <div className="max-h-[420px] overflow-auto">
        {flows.length === 0 ? (
          <div className="px-4 py-6 font-mono text-sm text-mist">Waiting for mixnet bootstrap…</div>
        ) : (
          <>
            <div className="space-y-2 p-3 md:hidden">
              {flows.map((flow) => (
                <article key={flow.id} className="rounded-xl border border-line bg-obsidian/50 p-3 font-mono text-[12px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-mist">{flow.timestamp.slice(11, 23)}</span>
                    <span className={`badge ${BADGE[flow.transport]}`}>{flow.transport}</span>
                  </div>
                  <div className="mt-2 text-frost">{flow.method}</div>
                  <div className="mt-1 break-all text-cyan">{flow.host}</div>
                  <div className="mt-2 flex justify-between text-mist">
                    <span>exit {flow.exitIp ?? "—"}</span>
                    <span>{flow.latencyMs} ms</span>
                  </div>
                </article>
              ))}
            </div>
            <table className="hidden min-w-full text-left font-mono text-[12px] md:table">
              <thead className="sticky top-0 bg-panel text-mist">
                <tr>
                  <th className="px-3 py-2 font-medium">Time</th>
                  <th className="px-3 py-2 font-medium">Method</th>
                  <th className="px-3 py-2 font-medium">Host</th>
                  <th className="px-3 py-2 font-medium">Transport</th>
                  <th className="px-3 py-2 font-medium">Exit IP</th>
                  <th className="px-3 py-2 font-medium">Latency</th>
                </tr>
              </thead>
              <tbody>
                {flows.map((flow) => (
                  <tr key={flow.id} className="border-t border-line/70">
                    <td className="whitespace-nowrap px-3 py-2 text-mist">{flow.timestamp.slice(11, 23)}</td>
                    <td className="px-3 py-2">{flow.method}</td>
                    <td className="px-3 py-2 text-cyan">{flow.host}</td>
                    <td className="px-3 py-2">
                      <span className={`badge ${BADGE[flow.transport]}`}>{flow.transport}</span>
                    </td>
                    <td className="px-3 py-2">{flow.exitIp ?? "—"}</td>
                    <td className="px-3 py-2">{flow.latencyMs} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </section>
  );
}
