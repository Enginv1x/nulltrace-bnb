"use client";

import { useEffect, useMemo, useState } from "react";
import { encodeFunctionData } from "viem";
import { ExitAttributionNote } from "@/components/ExitAttributionNote";
import { LatencyChart } from "@/components/LatencyChart";
import { useExitAttribution } from "@/hooks/useExitAttribution";
import { vaultAbi } from "@/lib/abis";
import { IP_ECHO_URL, PRIMARY_RPC } from "@/lib/constants";
import { DEPLOYMENT, isDeployed } from "@/lib/deployment";
import { getFlows } from "@/lib/flow-log";
import { clearnetBenchmarkRpc, mixnetIpLookup, mixnetJsonRpc } from "@/lib/mix-rpc";

type EvidenceBench = {
  tunnelSetupMs: number;
  flows: Array<{
    name: string;
    mixnet: { coldMs: number; warmMedianMs: number; warmP95Ms: number };
    clearnet: { coldMs: number; warmMedianMs: number; warmP95Ms: number };
  }>;
};

type EvidenceLeak = {
  target: string;
  bscRpcRequests: number;
  hosts: Array<{ host: string; class: string; count: number }>;
  cspViolations: Array<{ blockedUri: string; violatedDirective: string }>;
};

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
  const [evidenceBench, setEvidenceBench] = useState<EvidenceBench | null>(null);
  const [evidenceLeak, setEvidenceLeak] = useState<EvidenceLeak | null>(null);
  const { attribution } = useExitAttribution(mixIp, directIp);

  useEffect(() => {
    void fetch("/evidence/latency-bench.json")
      .then((res) => (res.ok ? res.json() : null))
      .then((value) => setEvidenceBench(value as EvidenceBench | null))
      .catch(() => setEvidenceBench(null));
    void fetch("/evidence/leak-audit.json")
      .then((res) => (res.ok ? res.json() : null))
      .then((value) => setEvidenceLeak(value as EvidenceLeak | null))
      .catch(() => setEvidenceLeak(null));
  }, []);

  const inventory = useMemo(
    () => [
      { flow: "BSC JSON-RPC reads (eth_*)", path: "Mixnet", notes: "viem http transport fetchFn = mixFetch" },
      { flow: "BSC tx broadcast (eth_sendRawTransaction)", path: "Mixnet", notes: "used when the wallet can sign offline" },
      { flow: "Wallet eth_sendTransaction fallback", path: "Local proxy", notes: "used only when MetaMask RPC is the NullTrace proxy" },
      { flow: "IP echo api.ipify.org via mixFetch", path: "Mixnet", notes: "source-IP proof, mixnet leg" },
      { flow: "validator.nymtech.net topology", path: "Clearnet bootstrap", notes: "required before any mixnet traffic exists" },
      { flow: "Nym entry gateway WebSocket", path: "Clearnet bootstrap", notes: "wss: allowed; mixnet payload stays inside WASM" },
      { flow: "api.ipify.org direct", path: "Clearnet proof", notes: "only used to compare against the mixnet exit IP" },
      {
        flow: "Same-origin /api/clearnet-rpc",
        path: "Clearnet baseline",
        notes: "read-only allowlist for the latency benchmark; browser-direct BSC RPC stays blocked",
      },
      { flow: "Browser-direct BSC RPC", path: "Blocked", notes: "JS leak guard blocks the host; CSP connect-src omits it" },
    ],
    [],
  );

  async function proveIp() {
    setIpBusy(true);
    setError(null);
    try {
      const direct = await fetch(IP_ECHO_URL);
      const directJson = (await direct.json()) as { ip: string };
      const mixed = await mixnetIpLookup();
      setDirectIp(directJson.ip);
      setMixIp(mixed);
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
        { name: "eth_chainId", method: "eth_chainId", params: [] },
        { name: "eth_blockNumber", method: "eth_blockNumber", params: [] },
        { name: "eth_getBalance", method: "eth_getBalance", params: ["0x0000000000000000000000000000000000000001", "latest"] },
        {
          name: "eth_call vaultStats",
          method: "eth_call",
          params: [{ to: vaultTo, data: vaultCall === "0x" ? "0x18160ddd" : vaultCall }, "latest"],
        },
      ];

      const rows: BenchRow[] = [];
      for (const flow of flows) {
        const directStarted = performance.now();
        await clearnetBenchmarkRpc(flow.method, flow.params);
        const directMs = Math.round(performance.now() - directStarted);

        const mixStarted = performance.now();
        await mixnetJsonRpc(flow.method, flow.params);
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
          Flow inventory, source-IP proof, and a four-flow latency benchmark. Direct IPs stay in this browser session.
        </p>
        {error ? <div className="mt-3 rounded-lg border border-leak/40 bg-leak/10 px-3 py-2 text-sm text-leak">{error}</div> : null}
      </section>

      <section className="panel overflow-hidden">
        <div className="border-b border-line px-4 py-3 text-sm font-semibold">Outbound Flow Inventory</div>
        <div className="space-y-2 p-3 md:hidden">
          {inventory.map((row) => (
            <article key={row.flow} className="rounded-xl border border-line bg-obsidian/50 p-3">
              <div className="text-sm text-frost">{row.flow}</div>
              <div className="mt-1 font-mono text-xs text-cyan">{row.path}</div>
              <div className="mt-2 text-sm text-mist">{row.notes}</div>
            </article>
          ))}
        </div>
        <div className="hidden overflow-x-auto md:block">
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
        </div>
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
        <ExitAttributionNote attribution={attribution} />
      </section>

      <section className="panel p-5">
        <h2 className="text-sm font-semibold">Recorded leak audit</h2>
        {evidenceLeak ? (
          <div className="mt-3 space-y-2 text-sm text-mist">
            <p>
              Target {evidenceLeak.target}. Browser-direct BSC RPC requests: {evidenceLeak.bscRpcRequests}.
            </p>
            <ul className="list-disc space-y-1 pl-5 font-mono text-xs">
              {evidenceLeak.hosts.map((row) => (
                <li key={row.host}>
                  {row.host} · {row.class} · {row.count}
                </li>
              ))}
            </ul>
            {evidenceLeak.cspViolations[0] ? (
              <p className="font-mono text-xs">
                CSP {evidenceLeak.cspViolations[0].violatedDirective} blocked {evidenceLeak.cspViolations[0].blockedUri}
              </p>
            ) : (
              <p>No CSP violation was recorded.</p>
            )}
          </div>
        ) : (
          <p className="mt-3 text-sm text-mist">No leak-audit evidence is published yet.</p>
        )}
      </section>

      <section className="panel p-5">
        <h2 className="text-sm font-semibold">Recorded latency benchmark</h2>
        {evidenceBench ? (
          <div className="mt-3 text-sm text-mist">
            <p>Tunnel setup {evidenceBench.tunnelSetupMs} ms. Warm median and p95 are in docs/evidence/latency-bench.md.</p>
            <div className="mt-3 overflow-x-auto">
              <table className="min-w-full text-left font-mono text-xs">
                <thead className="text-mist">
                  <tr>
                    <th className="py-1 pr-3">Flow</th>
                    <th className="py-1 pr-3">Mixnet warm median</th>
                    <th className="py-1 pr-3">Mixnet warm p95</th>
                    <th className="py-1 pr-3">Clearnet warm median</th>
                    <th className="py-1">Clearnet warm p95</th>
                  </tr>
                </thead>
                <tbody>
                  {evidenceBench.flows.map((flow) => (
                    <tr key={flow.name} className="border-t border-line/70">
                      <td className="py-1 pr-3">{flow.name}</td>
                      <td className="py-1 pr-3">{flow.mixnet.warmMedianMs} ms</td>
                      <td className="py-1 pr-3">{flow.mixnet.warmP95Ms} ms</td>
                      <td className="py-1 pr-3">{flow.clearnet.warmMedianMs} ms</td>
                      <td className="py-1">{flow.clearnet.warmP95Ms} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <LatencyChart
              flows={evidenceBench.flows.map((flow) => ({
                name: flow.name,
                mixnetWarmMedianMs: flow.mixnet.warmMedianMs,
                clearnetWarmMedianMs: flow.clearnet.warmMedianMs,
              }))}
            />
          </div>
        ) : (
          <p className="mt-3 text-sm text-mist">No latency evidence is published yet.</p>
        )}
      </section>

      <section className="panel p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold">4-Flow Latency Benchmark</h2>
            <p className="text-sm text-mist">
              Direct baseline uses same-origin <code className="font-mono text-cyan">/api/clearnet-rpc</code> because CSP
              blocks browser-direct BSC RPC. The endpoint accepts only{" "}
              <code className="font-mono text-cyan">eth_chainId</code>, <code className="font-mono text-cyan">eth_blockNumber</code>,{" "}
              <code className="font-mono text-cyan">eth_getBalance</code>, and <code className="font-mono text-cyan">eth_call</code>.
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
      <div className={`mt-1 font-mono text-lg ${tone === "mix" ? "text-mix" : "text-amber"}`}>{value ?? "n/a"}</div>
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
