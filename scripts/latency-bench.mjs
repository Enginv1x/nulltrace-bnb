#!/usr/bin/env node
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { summarize } from "./lib/stats.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PRIMARY_RPC = "https://bsc-testnet-rpc.publicnode.com";
const VAULT = "0xCB7C1cA758A2d3d1BbCB81a3fD756dBc395F4Bac";
const RECEIPT_TX = "0x72f1a57354445137b1429a686c17b586154d02de80d2e5ae896b28559c0fccc8";
const SAMPLES = Number(process.env.BENCH_SAMPLES ?? 20);

const FLOWS = [
  { name: "eth_chainId", method: "eth_chainId", params: [] },
  {
    name: "eth_getBalance",
    method: "eth_getBalance",
    params: ["0x0000000000000000000000000000000000000001", "latest"],
  },
  {
    name: "eth_call vaultStats",
    method: "eth_call",
    params: [{ to: VAULT, data: "0x6ff4ab8a" }, "latest"],
  },
  {
    name: "eth_getTransactionReceipt",
    method: "eth_getTransactionReceipt",
    params: [RECEIPT_TX],
  },
];

async function jsonRpc(fetchFn, method, params) {
  const started = Date.now();
  const response = await fetchFn(PRIMARY_RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const payload = await response.json();
  if (payload.error) throw new Error(payload.error.message ?? `${method} failed`);
  return Date.now() - started;
}

async function runSeries(fetchFn, flow) {
  const samples = [];
  for (let i = 0; i < SAMPLES; i += 1) {
    samples.push(await jsonRpc(fetchFn, flow.method, flow.params));
    process.stdout.write(`  ${flow.name} ${i + 1}/${SAMPLES} ${samples[samples.length - 1]} ms\n`);
  }
  return summarize(samples);
}

function markdown(result) {
  const lines = [
    "# Latency benchmark",
    "",
    `Recorded: ${result.recordedAt}`,
    `Primary RPC: ${result.rpc}`,
    `Samples per flow: ${result.samples}`,
    `Tunnel setup: ${result.tunnelSetupMs} ms`,
    "",
    "Sample 1 of each series is treated as cold. Samples 2-N are warm.",
    "",
    "| Flow | Mixnet cold | Mixnet warm median | Mixnet warm p95 | Clearnet cold | Clearnet warm median | Clearnet warm p95 |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
  ];
  for (const flow of result.flows) {
    lines.push(
      `| ${flow.name} | ${flow.mixnet.coldMs} | ${flow.mixnet.warmMedianMs} | ${flow.mixnet.warmP95Ms} | ${flow.clearnet.coldMs} | ${flow.clearnet.warmMedianMs} | ${flow.clearnet.warmP95Ms} |`,
    );
  }
  lines.push("");
  return lines.join("\n");
}

async function writeEvidence(result) {
  const json = `${JSON.stringify(result, null, 2)}\n`;
  const md = markdown(result);
  for (const dir of [path.join(ROOT, "docs/evidence"), path.join(ROOT, "web/public/evidence")]) {
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "latency-bench.json"), json);
    await writeFile(path.join(dir, "latency-bench.md"), md);
  }
}

async function main() {
  const { setupMixTunnel, mixFetch, disconnectMixTunnel } = await import("@nymproject/mix-fetch");
  const setupStarted = Date.now();
  await setupMixTunnel({ connectTimeoutMs: 60_000 });
  const tunnelSetupMs = Date.now() - setupStarted;
  process.stdout.write(`tunnel setup ${tunnelSetupMs} ms\n`);

  const flows = [];
  for (const flow of FLOWS) {
    process.stdout.write(`clearnet ${flow.name}\n`);
    const clearnet = await runSeries(fetch, flow);
    process.stdout.write(`mixnet ${flow.name}\n`);
    const mixnet = await runSeries(mixFetch, flow);
    flows.push({ name: flow.name, mixnet, clearnet });
  }

  const result = {
    recordedAt: new Date().toISOString(),
    rpc: PRIMARY_RPC,
    samples: SAMPLES,
    tunnelSetupMs,
    flows,
  };
  await writeEvidence(result);
  process.stdout.write(markdown(result));
  await disconnectMixTunnel().catch(() => undefined);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
