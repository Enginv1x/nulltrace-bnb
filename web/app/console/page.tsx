"use client";

import { useEffect, useMemo, useState } from "react";
import { WorldMap } from "@/components/WorldMap";
import { useSession } from "@/hooks/useSession";
import { PRIMARY_RPC } from "@/lib/constants";
import { probeCspDirectRpc } from "@/lib/csp-probe";
import { formatUtcTimestamp, subscribeFlows, type FlowEvent } from "@/lib/flow-log";
import { BlockedLeakError } from "@/lib/leak-guard";
import { mixnetJsonRpc } from "@/lib/mix-rpc";
import { formatUptime, sessionStats, shortIdentity } from "@/lib/session-stats";

export default function ConsolePage() {
  const session = useSession();
  const [flows, setFlows] = useState<FlowEvent[]>([]);
  const [selected, setSelected] = useState<FlowEvent | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => subscribeFlows(setFlows), []);

  useEffect(() => {
    let active = true;
    void mixnetJsonRpc("eth_blockNumber")
      .then(() => {
        if (active) setNote(null);
      })
      .catch((err) => {
        if (active) setNote(err instanceof Error ? err.message : "Initial mixnet read failed");
      });
    return () => {
      active = false;
    };
  }, []);

  const stats = useMemo(() => sessionStats(flows), [flows]);
  const connecting = session.tunnel.state !== "ready";
  const blocked = session.tunnel.state === "failed";
  const origin =
    session.attribution?.direct?.lat != null && session.attribution.direct.lon != null
      ? {
          lat: session.attribution.direct.lat,
          lon: session.attribution.direct.lon,
          label: session.attribution.direct.city ?? "You",
        }
      : null;
  const exit =
    session.attribution?.exit?.lat != null && session.attribution.exit.lon != null
      ? {
          lat: session.attribution.exit.lat,
          lon: session.attribution.exit.lon,
          label: session.attribution.nym?.country ?? session.attribution.exit.country ?? "Exit",
        }
      : null;

  async function liveRead() {
    setBusy(true);
    try {
      await mixnetJsonRpc("eth_blockNumber");
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Live read failed");
    } finally {
      setBusy(false);
    }
  }

  async function injectLeak() {
    setBusy(true);
    try {
      await fetch(PRIMARY_RPC, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
      });
      setNote("The direct RPC call was not blocked.");
    } catch (err) {
      await probeCspDirectRpc();
      setNote(err instanceof BlockedLeakError ? "BLOCKED LEAK: the guard intercepted the direct BSC RPC call." : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 xl:grid-cols-[220px_minmax(0,1fr)_280px]">
        <aside className="panel p-4 text-sm">
          <div className="font-mono text-[11px] uppercase tracking-wide text-mist">Live status</div>
          <p className="mt-2">
            {blocked ? "Tunnel failed" : connecting ? "Connecting" : "Protected via Nym"}
          </p>
          <dl className="mt-4 space-y-2 font-mono text-xs text-mist">
            <div>Exit {shortIdentity(session.attribution?.nym?.identityKey)}</div>
            <div>Country {session.attribution?.nym?.country ?? "n/a"}</div>
            <div>Role {session.attribution?.nym?.exitIpr ? "exit IPR" : "n/a"}</div>
            <div>ISP {session.attribution?.exit?.org ?? "n/a"}</div>
            <div>Uptime {session.readyAt ? formatUptime(session.uptimeSec) : "n/a"}</div>
          </dl>
        </aside>

        <section className="panel p-3">
          <WorldMap origin={origin} exit={exit} connecting={connecting} />
          <p className="mt-2 font-mono text-[11px] text-mist">
            Mix layers 1-3 are unlabelled hops. Their locations are hidden by design. The exit country comes from the live
            Nym directory match.
          </p>
        </section>

        <aside className="panel flex max-h-[640px] flex-col">
          <div className="flex flex-col gap-2 border-b border-line px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="font-mono text-[11px] uppercase tracking-wide text-mist">Live request feed</div>
            <div className="flex flex-wrap gap-2">
              <button className="btn-ghost px-2 py-1 text-xs" disabled={busy} onClick={() => void liveRead()}>
                Live read
              </button>
              <button className="btn-leak px-2 py-1 text-xs" disabled={busy} onClick={() => void injectLeak()}>
                Inject direct RPC
              </button>
            </div>
          </div>
          {note ? <p className="border-b border-line px-3 py-2 font-mono text-[11px] text-mist">{note}</p> : null}
          <div className="overflow-auto">
            {flows.length === 0 ? (
              <p className="px-3 py-4 text-sm text-mist">Waiting for the first observed request.</p>
            ) : (
              flows.map((flow) => (
                <button
                  key={flow.id}
                  className="block w-full border-b border-line px-3 py-2 text-left"
                  onClick={() => setSelected(flow)}
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-xs">
                    <span>{flow.method}</span>
                    <span className={flow.transport === "BLOCKED LEAK" ? "text-leak" : "text-mix"}>
                      {flow.transport === "BLOCKED LEAK" ? "BLOCKED" : "OK"}
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-mist">
                    {formatUtcTimestamp(flow.timestamp)} · {flow.latencyMs} ms · {flow.host}
                  </div>
                </button>
              ))
            )}
          </div>
        </aside>
      </div>

      {selected ? (
        <section className="panel grid gap-3 p-4 md:grid-cols-2">
          <div>
            <div className="font-mono text-[11px] uppercase text-mist">Request</div>
            <pre className="mt-2 overflow-auto font-mono text-xs">{selected.request ?? selected.detail ?? "No request body recorded."}</pre>
          </div>
          <div>
            <div className="font-mono text-[11px] uppercase text-mist">Response</div>
            <pre className="mt-2 overflow-auto font-mono text-xs">{selected.response ?? "No response body recorded."}</pre>
          </div>
        </section>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Flows covered" value={String(stats.flowsCovered)} note="distinct RPC methods this session" />
        <Stat label="Direct leaks" value={String(stats.directLeaks)} note="browser-direct BSC RPC" />
        <Stat label="p50 latency" value={stats.p50Ms == null ? "collecting" : `${stats.p50Ms} ms`} note={`${stats.sampleCount} mixnet RPC samples`} />
        <Stat label="p95 latency" value={stats.p95Ms == null ? "collecting" : `${stats.p95Ms} ms`} note={`${stats.sampleCount} mixnet RPC samples`} />
      </section>
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="panel p-4">
      <div className="font-mono text-[11px] uppercase tracking-wide text-mist">{label}</div>
      <div className="mt-2 text-2xl font-semibold">{value}</div>
      <div className="mt-1 text-xs text-mist">{note}</div>
    </div>
  );
}
