#!/usr/bin/env node
import { DEFAULT_HOST, DEFAULT_PORT, DEFAULT_RPC } from "./constants.js";
import { createStdoutSink } from "./logger.js";
import { createProxyServer } from "./server.js";
import { runSelfTest } from "./self-test.js";
import { ensureMixTunnel, mixFetch, readTunnelState, shutdownTunnel } from "./tunnel.js";

interface CliOptions {
  port: number;
  rpc: string;
  host: string;
  selfTest: boolean;
  help: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = {
    port: DEFAULT_PORT,
    rpc: DEFAULT_RPC,
    host: DEFAULT_HOST,
    selfTest: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--self-test") opts.selfTest = true;
    else if (arg === "--port") opts.port = Number(argv[++i]);
    else if (arg === "--rpc") opts.rpc = String(argv[++i] ?? DEFAULT_RPC);
    else if (arg === "--host") opts.host = String(argv[++i] ?? DEFAULT_HOST);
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

Listens on loopback and forwards every JSON-RPC POST through @nymproject/mix-fetch.
Direct clearnet fallback is rejected (fail-closed leak guard).
`);
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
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

  const shutdown = async () => {
    server.close();
    await shutdownTunnel();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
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
