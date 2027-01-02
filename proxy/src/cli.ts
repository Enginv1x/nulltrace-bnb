#!/usr/bin/env node
import { spawn } from "node:child_process";
import { DEFAULT_HOST, DEFAULT_PORT, DEFAULT_RPC } from "./constants.js";
import { createStdoutSink } from "./logger.js";
import { nextBackoffMs, tunnelShouldRestart } from "./reconnect.js";
import { createProxyServer } from "./server.js";
import { runSelfTest } from "./self-test.js";
import { ensureMixTunnel, mixFetch, readTunnelState, shutdownTunnel } from "./tunnel.js";
import { reportedTunnelState } from "./watchdog.js";

interface CliOptions {
  port: number;
  rpc: string;
  host: string;
  selfTest: boolean;
  help: boolean;
  worker: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = {
    port: DEFAULT_PORT,
    rpc: DEFAULT_RPC,
    host: DEFAULT_HOST,
    selfTest: false,
    help: false,
    worker: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--self-test") opts.selfTest = true;
    else if (arg === "--port") opts.port = Number(argv[++i]);
    else if (arg === "--rpc") opts.rpc = String(argv[++i] ?? DEFAULT_RPC);
    else if (arg === "--host") opts.host = String(argv[++i] ?? DEFAULT_HOST);
    else if (arg === "--worker") opts.worker = true;
    else throw new Error(`unknown argument: ${arg}`);
  }

  if (!Number.isInteger(opts.port) || opts.port <= 0) {
    throw new Error(`invalid --port ${opts.port}`);
  }
  if (opts.host !== "127.0.0.1" && opts.host !== "localhost") {
    throw new Error("proxy host must be 127.0.0.1 or localhost");
  }
  return opts;
}

function printHelp(): void {
  process.stdout.write(`NullTrace local Nym JSON-RPC proxy

Usage:
  nulltrace-proxy [--port 8545] [--rpc URL] [--host 127.0.0.1]
  nulltrace-proxy --self-test [--rpc URL]

Listens on loopback and forwards JSON-RPC through @nymproject/mix-fetch.
Direct clearnet fallback is rejected (fail-closed leak guard).
setupMixTunnel is one-shot per process, so the CLI restarts the worker if the tunnel fails.
`);
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  if (!opts.worker && !opts.selfTest) {
    await supervise(opts);
    return;
  }

  process.stdout.write("NullTrace proxy: bringing up Nym mixnet tunnel (one-shot per process)...\n");
  await ensureMixTunnel();
  const state = await readTunnelState();
  process.stdout.write(`Tunnel state: ${state.state}\n`);

  if (opts.selfTest) {
    const result = await runSelfTest(opts.rpc);
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    if (!result.ipsDiffer) {
      process.stderr.write("self-test failed: mixnet exit IP matched the direct IP\n");
      await shutdownTunnel();
      process.exit(1);
    }
    await shutdownTunnel();
    process.exit(0);
  }

  const server = createProxyServer({
    host: opts.host,
    port: opts.port,
    rpcUrl: opts.rpc,
    mixFetch,
    getTunnelState: readTunnelState,
    log: createStdoutSink(),
  });

  server.on("listening", () => {
    process.stdout.write(`NullTrace proxy listening on http://${opts.host}:${opts.port}\n`);
    process.stdout.write(`Upstream RPC (mixnet only): ${opts.rpc}\n`);
    process.stdout.write("Point MetaMask Custom RPC to this URL for system-wide mixnet protection.\n");
  });

  const watch = watchTunnel(async () => {
    const state = await readTunnelState().catch(() => ({ state: "failed" as const }));
    const reported = reportedTunnelState(state.state);
    if (!tunnelShouldRestart(state.state) && reported !== "degraded") return;
    process.stderr.write(`NullTrace proxy tunnel ${state.state}; exiting so the supervisor can restart the worker.\n`);
    server.close();
    await shutdownTunnel().catch(() => undefined);
    process.exit(75);
  });
  watch();

  const shutdown = async () => {
    server.close();
    await shutdownTunnel();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

async function supervise(opts: CliOptions): Promise<void> {
  let stopping = false;
  let attempt = 0;
  let child: ReturnType<typeof spawn> | undefined;
  const stop = () => {
    stopping = true;
    child?.kill("SIGTERM");
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  process.stdout.write(
    "NullTrace proxy: mix-fetch setupMixTunnel is one-shot per process, so a failed tunnel is recovered by restarting the worker.\n",
  );

  while (!stopping) {
    const started = Date.now();
    child = spawn(process.execPath, workerArgs(), { stdio: "inherit" });
    const code = await new Promise<number>((resolve) => {
      child?.once("exit", (exitCode) => resolve(exitCode ?? 1));
    });
    if (stopping) break;
    if (Date.now() - started > 60_000) attempt = 0;
    attempt += 1;
    const waitMs = nextBackoffMs(attempt);
    process.stderr.write(`NullTrace proxy worker exited with ${code}. Restarting in ${waitMs} ms.\n`);
    await sleep(waitMs);
  }
}

function workerArgs(): string[] {
  const args = [...process.execArgv, process.argv[1] ?? "", ...process.argv.slice(2)];
  if (!args.includes("--worker")) args.push("--worker");
  return args.filter(Boolean);
}

function watchTunnel(check: () => Promise<void>): () => void {
  return () => {
    const timer = setInterval(() => {
      void check();
    }, 2000);
    timer.unref?.();
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

main().catch(async (err) => {
  process.stderr.write(`${err instanceof Error ? err.stack ?? err.message : String(err)}\n`);
  try {
    await shutdownTunnel();
  } catch {
    // Tunnel shutdown can fail after a setup error; still exit.
  }
  process.exit(1);
});
