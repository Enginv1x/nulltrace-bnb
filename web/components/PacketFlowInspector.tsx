"use client";

import { useEffect, useState } from "react";
import { formatUtcTimestamp, subscribeFlows, type FlowEvent, type FlowTransport } from "@/lib/flow-log";
import { PRIMARY_RPC } from "@/lib/constants";
import { mixnetJsonRpc } from "@/lib/mix-rpc";

let initialReadPromise: Promise<string> | undefined;

async function readLatestBlock() {
  try {
    return await mixnetJsonRpc<string>("eth_blockNumber", [], PRIMARY_RPC, false);
  } catch {
    return await mixnetJsonRpc<string>("eth_blockNumber");
  }
}

function startInitialRead() {
  initialReadPromise ??= readLatestBlock().catch((err) => {
    initialReadPromise = undefined;
    throw err;
  });
  return initialReadPromise;
}

const BADGE: Record<FlowTransport, string> = {
  "NYM MIXNET": "bg-mix/15 text-mix",
  "BOOTSTRAP EXCEPTION": "bg-amber/15 text-amber",
  "BLOCKED LEAK": "bg-leak/15 text-leak",
  "DIRECT CLEARNET": "bg-cyan/15 text-cyan",
};

export function PacketFlowInspector() {
  const [flows, setFlows] = useState<FlowEvent[]>([]);
  const [liveBusy, setLiveBusy] = useState(false);
  const [liveNote, setLiveNote] = useState<string>("Starting an initial mixnet read…");

  useEffect(() => subscribeFlows(setFlows), []);

  useEffect(() => {
    let active = true;
    async function initialRead() {
      setLiveBusy(true);
      try {
        const block = await startInitialRead();
        if (active) setLiveNote(`Latest block ${BigInt(block).toString()} via mixnet`);
      } catch (err) {
        if (active) setLiveNote(err instanceof Error ? err.message : "Initial mixnet read failed");
      } finally {
        if (active) setLiveBusy(false);
      }
    }
    void initialRead();
    return () => {
      active = false;
    };
  }, []);

  async function liveRead() {
    setLiveBusy(true);
    try {
      const block = await mixnetJsonRpc<string>("eth_blockNumber", [], PRIMARY_RPC, false);
      setLiveNote(`Latest block ${BigInt(block).toString()} via mixnet`);
    } catch (err) {
      setLiveNote(err instanceof Error ? err.message : "Live read failed");
    } finally {
      setLiveBusy(false);
    }
  }

  return (
    <section className="panel overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold">Live Packet-Flow Inspector</h2>
          <p className="font-mono text-[11px] text-mist">Every outbound call observed by the NullTrace guard. Times are UTC.</p>
          <p className="mt-1 font-mono text-[11px] text-mist">{liveNote}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] text-mist">{flows.length} events</span>
          <button className="btn-ghost px-2 py-1 text-xs" disabled={liveBusy} onClick={() => void liveRead()}>
            {liveBusy ? "Reading…" : "Live read"}
          </button>
        </div>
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
                    <span className="text-mist">{formatUtcTimestamp(flow.timestamp)}</span>
                    <span className={`badge ${BADGE[flow.transport]}`}>{flow.transport}</span>
                  </div>
                  <div className="mt-2 text-frost">{flow.method}</div>
                  <div className="mt-1 break-all text-cyan">{flow.host}</div>
                  <div className="mt-2 flex justify-between text-mist">
                    <span>exit {flow.exitIp ?? "none"}</span>
                    <span>{flow.latencyMs} ms</span>
                  </div>
                </article>
              ))}
            </div>
            <table className="hidden min-w-full text-left font-mono text-[12px] md:table">
              <thead className="sticky top-0 bg-panel text-mist">
                <tr>
                  <th className="px-3 py-2 font-medium">Time (UTC)</th>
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
                    <td className="whitespace-nowrap px-3 py-2 text-mist">{formatUtcTimestamp(flow.timestamp)}</td>
                    <td className="px-3 py-2">{flow.method}</td>
                    <td className="px-3 py-2 text-cyan">{flow.host}</td>
                    <td className="px-3 py-2">
                      <span className={`badge ${BADGE[flow.transport]}`}>{flow.transport}</span>
                    </td>
                    <td className="px-3 py-2">{flow.exitIp ?? "none"}</td>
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
