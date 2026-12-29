"use client";

import { useMemo, useState } from "react";
import { encodeFunctionData } from "viem";
import { vaultAbi } from "@/lib/abis";
import { IP_ECHO_URL, PRIMARY_RPC } from "@/lib/constants";
import { DEPLOYMENT, isDeployed } from "@/lib/deployment";
import { getFlows } from "@/lib/flow-log";
import { clearnetBenchmarkRpc, mixnetJsonRpc } from "@/lib/mix-rpc";
import { mixFetch } from "@/lib/tunnel";

type BenchRow = {
  name: string;
  directMs: number;
  mixnetMs: number;
};

export default function ReportPage() {
  const [directIp, setDirectIp] = useState<string | null>(null);
  const [mixIp, setMixIp] = useState<string | null>(null);
  const [ipBusy, setIpBusy] = useState(false);
  const [bench, setBench] = useState<BenchRow[]>([]);
  const [benchBusy, setBenchBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const inventory = useMemo(
    () => [
      { flow: "BSC JSON-RPC reads (eth_*)", path: "Mixnet", notes: "viem http transport fetchFn = mixFetch" },
      { flow: "BSC tx broadcast (eth_sendRawTransaction)", path: "Mixnet", notes: "signed locally, broadcast via mixnet" },
      { flow: "IP echo api.ipify.org via mixFetch", path: "Mixnet", notes: "source-IP proof, mixnet leg" },
      { flow: "validator.nymtech.net topology", path: "Clearnet bootstrap", notes: "required before any mixnet traffic exists" },
      { flow: "Nym entry gateway WebSocket", path: "Clearnet bootstrap", notes: "wss: allowed; mixnet payload stays inside WASM" },
      { flow: "api.ipify.org direct", path: "Clearnet proof", notes: "only used to compare against the mixnet exit IP" },
      { flow: "Browser-direct BSC RPC", path: "Blocked", notes: "JS leak guard + CSP connect-src omission" },
    ],
    [],
  );

  async function proveIp() {
    setIpBusy(true);
    setError(null);
    try {
      const direct = await fetch(IP_ECHO_URL);
      const directJson = (await direct.json()) as { ip: string };
      const mixed = await mixFetch(IP_ECHO_URL);
      const mixJson = (await mixed.json()) as { ip: string };
      setDirectIp(directJson.ip);
      setMixIp(mixJson.ip);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIpBusy(false);
    }
  }

  async function runBenchmark() {
    setBenchBusy(true);
    setError(null);
    try {
      const vaultCall = isDeployed()
        ? encodeFunctionData({ abi: vaultAbi, functionName: "vaultStats" })
        : "0x";
      const vaultTo = isDeployed() ? DEPLOYMENT.nullTraceVault : "0x0000000000000000000000000000000000000001";

      const flows: Array<{ name: string; method: string; params: unknown[] }> = [
        { name: "eth_blockNumber + eth_gasPrice", method: "eth_blockNumber", params: [] },
        { name: "eth_getBalance", method: "eth_getBalance", params: ["0x0000000000000000000000000000000000000001", "latest"] },
        {
          name: "eth_call vaultStats",
          method: "eth_call",
          params: [{ to: vaultTo, data: vaultCall === "0x" ? "0x18160ddd" : vaultCall }, "latest"],
        },
        {
          name: "eth_estimateGas",
          method: "eth_estimateGas",
          params: [{ to: "0x0000000000000000000000000000000000000001", value: "0x0" }],
        },
      ];

      const rows: BenchRow[] = [];
      for (const flow of flows) {
        const directStarted = performance.now();
        if (flow.name.startsWith("eth_blockNumber")) {
          await clearnetBenchmarkRpc("eth_blockNumber");
          await clearnetBenchmarkRpc("eth_gasPrice");
        } else {
          await clearnetBenchmarkRpc(flow.method, flow.params);
        }
        const directMs = Math.round(performance.now() - directStarted);

        const mixStarted = performance.now();
        if (flow.name.startsWith("eth_blockNumber")) {
          await mixnetJsonRpc("eth_blockNumber");
          await mixnetJsonRpc("eth_gasPrice");
        } else {
          await mixnetJsonRpc(flow.method, flow.params);
        }
        const mixnetMs = Math.round(performance.now() - mixStarted);
        rows.push({ name: flow.name, directMs, mixnetMs });
      }
      setBench(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBenchBusy(false);
    }
  }

  function exportReport() {
    const lines = [
      "# NullTrace Routing Report",
      "",
      `Generated: ${new Date().toISOString()}`,
      `Primary RPC: ${PRIMARY_RPC}`,
      "",
      "## Source-IP proof",
      "",
      `- Direct IP (session): ${directIp ?? "not run"}`,
      `- Nym exit IP: ${mixIp ?? "not run"}`,
      `- Differ: ${directIp && mixIp ? String(directIp !== mixIp) : "n/a"}`,
      "",
      "## 4-flow latency benchmark",
      "",
      "| Flow | Direct (ms) | Nym mixnet (ms) |",
      "| --- | ---: | ---: |",
      ...bench.map((row) => `| ${row.name} | ${row.directMs} | ${row.mixnetMs} |`),
      "",
      "## Recent packet flows",
      "",
      ...getFlows()
        .slice(0, 40)
        .map((flow) => `- ${flow.timestamp} ${flow.transport} ${flow.method} ${flow.host} ${flow.latencyMs}ms`),
      "",
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ROUTING_REPORT.md";
    a.click();
    URL.revokeObjectURL(url);
  }

  const maxMs = Math.max(1, ...bench.flatMap((row) => [row.directMs, row.mixnetMs]));

  return (
    <div className="space-y-6">
      <section className="panel p-5">
        <h1 className="text-2xl font-semibold">Live Routing Report</h1>
        <p className="mt-2 max-w-3xl text-sm text-mist">
          Maps to Nym’s network-privacy judging criteria: flow inventory, source-IP proof, and a four-flow latency
          benchmark. Direct IPs stay in this browser session; committed docs use RFC 5737 addresses.
        </p>
        {error ? <div className="mt-3 rounded-lg border border-leak/40 bg-leak/10 px-3 py-2 text-sm text-leak">{error}</div> : null}
      </section>

      <section className="panel overflow-hidden">
        <div className="border-b border-line px-4 py-3 text-sm font-semibold">Outbound Flow Inventory</div>
        <table className="min-w-full text-left text-sm">
          <thead className="font-mono text-[11px] text-mist">
            <tr>
              <th className="px-4 py-2">Flow</th>
              <th className="px-4 py-2">Path</th>
              <th className="px-4 py-2">Notes</th>
            </tr>
          </thead>
          <tbody>
            {inventory.map((row) => (
              <tr key={row.flow} className="border-t border-line/70">
                <td className="px-4 py-2">{row.flow}</td>
                <td className="px-4 py-2 font-mono text-xs text-cyan">{row.path}</td>
                <td className="px-4 py-2 text-mist">{row.notes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="panel p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold">Source-IP Proof</h2>
            <p className="text-sm text-mist">Compares clearnet ipify vs mixnet ipify. Live IPs are session-only.</p>
          </div>
          <button className="btn-mix" disabled={ipBusy} onClick={() => void proveIp()}>
            {ipBusy ? "Proving…" : "Run Source-IP Proof"}
          </button>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <IpCard label="Direct IP" value={directIp} tone="amber" />
          <IpCard label="Nym exit IP" value={mixIp} tone="mix" />
        </div>
      </section>

      <section className="panel p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold">4-Flow Latency Benchmark</h2>
            <p className="text-sm text-mist">
              Direct baseline uses same-origin `/api/clearnet-rpc` because CSP blocks browser-direct BSC RPC.
            </p>
          </div>
          <div className="flex gap-2">
            <button className="btn-mix" disabled={benchBusy} onClick={() => void runBenchmark()}>
              {benchBusy ? "Running…" : "Run benchmark"}
            </button>
            <button className="btn-ghost" onClick={exportReport}>
              Export ROUTING_REPORT.md
            </button>
          </div>
        </div>
        <div className="mt-5 space-y-4">
          {bench.map((row) => (
            <div key={row.name}>
              <div className="mb-1 flex justify-between font-mono text-xs text-mist">
                <span>{row.name}</span>
                <span>
                  direct {row.directMs} ms · mixnet {row.mixnetMs} ms
                </span>
              </div>
              <Bar label="direct" ms={row.directMs} max={maxMs} color="bg-cyan" />
              <Bar label="mixnet" ms={row.mixnetMs} max={maxMs} color="bg-mix" />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function IpCard({ label, value, tone }: { label: string; value: string | null; tone: "amber" | "mix" }) {
  return (
    <div className="rounded-xl border border-line bg-obsidian/50 px-4 py-3">
      <div className="font-mono text-[11px] uppercase text-mist">{label}</div>
      <div className={`mt-1 font-mono text-lg ${tone === "mix" ? "text-mix" : "text-amber"}`}>{value ?? "—"}</div>
    </div>
  );
}

function Bar({ label, ms, max, color }: { label: string; ms: number; max: number; color: string }) {
  return (
    <div className="mb-1 flex items-center gap-2">
      <span className="w-14 font-mono text-[11px] text-mist">{label}</span>
      <div className="h-2 flex-1 rounded bg-line">
        <div className={`h-2 rounded ${color}`} style={{ width: `${Math.max(4, (ms / max) * 100)}%` }} />
      </div>
    </div>
  );
}
