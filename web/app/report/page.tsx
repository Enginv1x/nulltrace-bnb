"use client";

import { useState } from "react";
import { ExitAttributionNote } from "@/components/ExitAttributionNote";
import { LatencyChart } from "@/components/LatencyChart";
import { useSession } from "@/hooks/useSession";
import { PRIMARY_RPC } from "@/lib/constants";
import { getFlows } from "@/lib/flow-log";
import latency from "@/public/evidence/latency-bench.json";
import leak from "@/public/evidence/leak-audit.json";

export default function ReportPage() {
  const session = useSession();
  const [error] = useState<string | null>(null);

  function exportReport() {
    const lines = [
      "# NullTrace measurement note",
      "",
      `Generated: ${new Date().toISOString()}`,
      `Primary RPC: ${PRIMARY_RPC}`,
      "",
      "## Source IP",
      "",
      `- Direct IP (session): ${session.directIp ?? "not yet"}`,
      `- Nym exit IP: ${session.exitIp ?? "not yet"}`,
      `- Exit identity: ${session.attribution?.nym?.identityKey ?? "n/a"}`,
      `- Exit country: ${session.attribution?.nym?.country ?? "n/a"}`,
      "",
      "## Recorded leak audit",
      "",
      `- Browser-direct BSC RPC requests: ${leak.bscRpcRequests}`,
      "",
      "## Recorded latency",
      "",
      ...latency.flows.map(
        (flow) =>
          `- ${flow.name}: mixnet warm median ${flow.mixnet.warmMedianMs} ms, p95 ${flow.mixnet.warmP95Ms} ms`,
      ),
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
    a.download = "nulltrace-measurement-note.md";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <article className="space-y-12">
      <header className="max-w-3xl">
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-mist">Measurement note</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">What does your RPC provider see?</h1>
        <p className="mt-4 text-base text-mist">
          I measured BSC Testnet JSON-RPC through the Nym mixnet and compared it with a same-origin clearnet baseline.
          The numbers below are from the committed evidence and from this browser session.
        </p>
        <button className="btn-ghost mt-4" onClick={exportReport}>
          Export Markdown
        </button>
        {error ? <p className="mt-3 text-sm text-leak">{error}</p> : null}
      </header>

      <figure className="panel p-5">
        <svg viewBox="0 0 720 120" className="w-full" role="img" aria-label="Request path from wallet to BSC RPC">
          {[
            [20, "Wallet"],
            [150, "Entry"],
            [280, "Mix 1-3"],
            [430, "Exit"],
            [560, "BSC RPC"],
          ].map(([x, label]) => (
            <g key={String(label)}>
              <rect x={Number(x)} y="36" width="110" height="40" fill="none" stroke="#141414" />
              <text x={Number(x) + 55} y="60" textAnchor="middle" fontSize="12" fill="#141414">
                {label}
              </text>
            </g>
          ))}
          <path d="M130 56 H150 M260 56 H280 M390 56 H430 M540 56 H560" stroke="#ff5a1f" />
          <path d="M75 90 H615" stroke="#b42318" strokeDasharray="4 4" />
          <text x="300" y="108" fontSize="11" fill="#b42318">
            direct path blocked
          </text>
        </svg>
        <figcaption className="mt-3 text-sm text-mist">
          Figure 1. The RPC provider sees the exit gateway. The direct path is blocked before it leaves the browser.
        </figcaption>
      </figure>

      <section>
        <h2 className="text-2xl font-semibold">1 Flow coverage</h2>
        <p className="mt-2 text-sm text-mist">
          Reads and signed broadcasts from the console go through mixFetch. Wallet broadcasts stay on Nym only when the
          wallet can sign offline or the local proxy has confirmed a fresh MetaMask marker.
        </p>
      </section>

      <section>
        <h2 className="text-2xl font-semibold">2 Source IP</h2>
        <p className="mt-2 text-sm text-mist">
          Direct IP {session.directIp ?? "looking up"}. Exit IP {session.exitIp ?? "waiting for the tunnel"}.
        </p>
        <ExitAttributionNote attribution={session.attribution} />
      </section>

      <section>
        <h2 className="text-2xl font-semibold">3 Bypass</h2>
        <p className="mt-2 text-sm text-mist">
          Recorded leak audit: {leak.bscRpcRequests} browser-direct BSC RPC requests. CSP connect-src blocked the public
          testnet RPC host.
        </p>
        <ul className="mt-3 space-y-1 font-mono text-xs text-mist">
          {leak.hosts.map((row) => (
            <li key={`${row.host}-${row.class}`}>
              {row.host || "(no host)"} · {row.class} · {row.count}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="text-2xl font-semibold">4 Latency</h2>
        <p className="mt-2 text-sm text-mist">
          Tunnel setup {latency.tunnelSetupMs} ms. Sample 1 of each series is cold. The first mixnet eth_chainId took{" "}
          {latency.flows[0]?.mixnet.coldMs} ms.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left font-mono text-xs">
            <thead>
              <tr className="border-b border-line">
                <th className="py-2 pr-3">Flow</th>
                <th className="py-2 pr-3">Mixnet warm median</th>
                <th className="py-2 pr-3">Mixnet warm p95</th>
                <th className="py-2 pr-3">Clearnet warm median</th>
                <th className="py-2">Clearnet warm p95</th>
              </tr>
            </thead>
            <tbody>
              {latency.flows.map((flow) => (
                <tr key={flow.name} className="border-b border-line">
                  <td className="py-2 pr-3">{flow.name}</td>
                  <td className="py-2 pr-3">{flow.mixnet.warmMedianMs} ms</td>
                  <td className="py-2 pr-3">{flow.mixnet.warmP95Ms} ms</td>
                  <td className="py-2 pr-3">{flow.clearnet.warmMedianMs} ms</td>
                  <td className="py-2">{flow.clearnet.warmP95Ms} ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <LatencyChart
          flows={latency.flows.map((flow) => ({
            name: flow.name,
            mixnetWarmMedianMs: flow.mixnet.warmMedianMs,
            clearnetWarmMedianMs: flow.clearnet.warmMedianMs,
          }))}
        />
      </section>

      <section>
        <h2 className="text-2xl font-semibold">Limits</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-mist">
          <li>Nym bootstrap still reveals the client IP to the entry gateway.</li>
          <li>Mix node locations are not published by the tunnel, so this note does not invent them.</li>
          <li>Addresses, amounts, and invoice memos remain visible on chain.</li>
        </ul>
      </section>
    </article>
  );
}
