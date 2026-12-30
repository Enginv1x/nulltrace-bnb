"use client";

import { useEffect, useMemo, useState } from "react";
import { encodeFunctionData } from "viem";
import { WorldMap } from "@/components/WorldMap";
import { useSession } from "@/hooks/useSession";
import { vaultAbi } from "@/lib/abis";
import { PRIMARY_RPC } from "@/lib/constants";
import { probeCspDirectRpc } from "@/lib/csp-probe";
import { DEPLOYMENT } from "@/lib/deployment";
import { formatUtcTimestamp, subscribeFlows, type FlowEvent, type FlowTransport } from "@/lib/flow-log";
import { BlockedLeakError } from "@/lib/leak-guard";
import { mixnetJsonRpc } from "@/lib/mix-rpc";
import { formatUptime, sessionStats, shortIdentity } from "@/lib/session-stats";

const TAG: Record<FlowTransport, string> = {
  "NYM MIXNET": "mixnet",
  "BOOTSTRAP EXCEPTION": "bootstrap",
  "BLOCKED LEAK": "blocked",
  "DIRECT CLEARNET": "clearnet",
};

let warmupPromise: Promise<void> | undefined;

async function warmSession() {
  const vaultCall = encodeFunctionData({ abi: vaultAbi, functionName: "vaultStats" });
  await mixnetJsonRpc("eth_chainId");
  await mixnetJsonRpc("eth_blockNumber");
  await mixnetJsonRpc("eth_getBalance", [DEPLOYMENT.nullTraceVault, "latest"]);
  await mixnetJsonRpc("eth_call", [{ to: DEPLOYMENT.nullTraceVault, data: vaultCall }, "latest"]);
  await mixnetJsonRpc("eth_blockNumber");
  await mixnetJsonRpc("eth_blockNumber");
}

export default function ConsolePage() {
  const session = useSession();
  const [flows, setFlows] = useState<FlowEvent[]>([]);
  const [selected, setSelected] = useState<FlowEvent | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => subscribeFlows(setFlows), []);

  useEffect(() => {
    if (session.tunnel.state !== "ready") return;
    warmupPromise ??= warmSession().catch(() => {
      warmupPromise = undefined;
      return warmSession();
    });
  }, [session.tunnel.state]);

  const stats = useMemo(() => sessionStats(flows), [flows]);
  const connecting = session.tunnel.state !== "ready";
  const failed = session.tunnel.state === "failed";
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
          label: session.attribution.nym?.country ?? session.attribution.exit.country ?? "unknown",
        }
      : null;

  async function liveRead() {
    setBusy(true);
    try {
      await mixnetJsonRpc("eth_blockNumber");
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
    } catch (err) {
      if (!(err instanceof BlockedLeakError)) {
        await probeCspDirectRpc();
      } else {
        await probeCspDirectRpc();
      }
    } finally {
      setBusy(false);
    }
  }

  async function copyIdentity() {
    const value = session.attribution?.nym?.identityKey;
    if (!value) return;
    await navigator.clipboard.writeText(value);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  }

  return (
    <div className="flex flex-col gap-3 xl:h-[calc(100vh-5.75rem)] xl:overflow-hidden">
      <div className="grid min-h-0 flex-1 gap-3 xl:grid-cols-[280px_minmax(0,1fr)_minmax(0,332px)] xl:grid-rows-[minmax(0,1fr)] xl:items-stretch">
        <div className="flex min-h-0 flex-col gap-3 xl:h-full">
          <aside className="panel">
            <div className="border-b border-line px-4 py-2 font-mono text-[11px] uppercase tracking-wide text-mist">Live status</div>
            <Row label="State" value={failed ? "Tunnel failed" : connecting ? "Connecting" : "Protected via Nym"} dot={failed ? "bg-leak" : connecting ? "bg-amber" : "bg-mix"} />
            <Row label="Protection" value={failed ? "Blocked" : connecting ? "Starting" : "Active"} />
            <Row label="Transport" value="Nym mixnet" />
            <Row label="Route" value="entry, 3 mix layers, exit" nowrap />
          </aside>
          <aside className="panel xl:flex xl:min-h-0 xl:flex-1 xl:flex-col">
            <div className="border-b border-line px-4 py-2 font-mono text-[11px] uppercase tracking-wide text-mist">Exit node</div>
            <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2 font-mono text-xs">
              <span className="text-mist">Identity</span>
              <button className="text-frost" title="Copy identity" onClick={() => void copyIdentity()}>
                {copied ? "Copied" : shortIdentity(session.attribution?.nym?.identityKey)}
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2 font-mono text-xs">
              <span className="text-mist">Country</span>
              <span className="border border-line px-1.5 py-0.5">
                {session.attribution?.nym?.country ?? session.attribution?.exit?.country ?? "n/a"}
              </span>
            </div>
            <Row label="Role" value={session.attribution?.nym?.exitIpr ? "exit IPR" : "n/a"} />
            <Row label="ISP" value={session.attribution?.exit?.org ?? "n/a"} />
            <Row label="Uptime" value={session.readyAt ? formatUptime(session.uptimeSec) : "n/a"} />
            <Row label="Updated" value={session.updatedAt ? `${session.updatedAt.slice(11, 19)} UTC` : "n/a"} />
          </aside>
        </div>

        <section className="panel flex min-h-0 flex-col xl:h-full">
          <div className="flex flex-wrap gap-x-4 gap-y-1 border-b border-line px-3 py-2 font-mono text-[11px] text-mist">
            <span>You</span>
            <span className="text-amber">Request route</span>
            <span className="text-mix">Protected traffic</span>
            <span className="text-leak">Blocked</span>
            <span>Mix layer locations hidden by design</span>
          </div>
          <div className="map-stage">
            <WorldMap origin={origin} exit={exit} connecting={connecting} />
          </div>
        </section>

        <aside className="panel flex min-h-0 min-w-0 max-h-[640px] flex-col overflow-hidden xl:h-full xl:max-h-none">
          <div className="flex flex-col gap-2 border-b border-line px-3 py-2">
            <div className="font-mono text-[11px] uppercase tracking-wide text-mist">Live request feed</div>
            <div className="flex flex-wrap items-center gap-2">
              <button className="btn-ghost whitespace-nowrap px-2 py-1 text-xs" disabled={busy} onClick={() => void liveRead()}>
                Live read
              </button>
              <button className="btn-leak whitespace-nowrap px-2 py-1 text-xs" disabled={busy} onClick={() => void injectLeak()}>
                Inject direct RPC
              </button>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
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
                  <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px] text-mist">
                    <span className="border border-line px-1">{TAG[flow.transport]}</span>
                    <span>{formatUtcTimestamp(flow.timestamp)}</span>
                    <span>{flow.latencyMs} ms</span>
                  </div>
                  <div className="mt-1 break-words font-mono text-[11px] text-mist">{flow.host}</div>
                  {flow.transport === "BLOCKED LEAK" ? (
                    <p className="mt-1 text-[11px] text-leak">The guard intercepted this direct BSC RPC call.</p>
                  ) : null}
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

      <section className="grid shrink-0 grid-cols-2 gap-3 xl:grid-cols-5">
        <Stat label="Flows covered" value={String(stats.flowsCovered)} note="distinct mixnet RPC methods" />
        <Stat label="Direct leaks" value={String(stats.directLeaks)} note="browser-direct BSC RPC" />
        <Stat
          label="Cold start"
          value={stats.coldStartMs == null ? "collecting" : `${stats.coldStartMs} ms`}
          note="first mixnet RPC"
        />
        <Stat
          label="p50 latency"
          value={stats.p50Ms == null ? "collecting" : `${stats.p50Ms} ms`}
          note={`warm, from ${stats.warmSampleCount} mixnet samples`}
        />
        <Stat
          label="p95 latency"
          value={stats.p95Ms == null ? "collecting" : `${stats.p95Ms} ms`}
          note={`warm, from ${stats.warmSampleCount} mixnet samples`}
        />
      </section>
    </div>
  );
}

function Row({ label, value, dot, nowrap }: { label: string; value: string; dot?: string; nowrap?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2 font-mono text-xs last:border-b-0">
      <span className="shrink-0 text-mist">{label}</span>
      <span className="inline-flex min-w-0 items-center justify-end gap-2 text-right text-frost">
        {dot ? <span className={`h-1.5 w-1.5 shrink-0 ${dot}`} /> : null}
        <span className={nowrap ? "whitespace-nowrap" : "break-words"}>{value}</span>
      </span>
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="panel p-4">
      <div className="whitespace-nowrap font-mono text-[11px] uppercase tracking-wide text-mist">{label}</div>
      <div className="mt-2 text-2xl font-semibold">{value}</div>
      <div className="mt-1 text-xs text-mist">{note}</div>
    </div>
  );
}
