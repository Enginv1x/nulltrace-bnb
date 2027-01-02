import { LOCAL_PROXY_HEALTH, LOCAL_PROXY_RPC } from "./constants";
import { proxyFetchInit } from "./proxy-fetch";
import { shouldKeepWaitingForProxy } from "./proxy-wait";
import { markerSeen, randomMarkerAddress } from "./proxy-marker";
import { proxyRefusalMessage, tunnelNeedsReconnect, type ProxyRefusal } from "./proxy-refusal";
import { walletErrorCode, walletErrorMessage } from "./wallet-error";

export { proxyRefusalMessage, tunnelNeedsReconnect };
export type { ProxyRefusal };

export type ProxyHealth = {
  reachable: boolean;
  ok: boolean;
  failClosed: boolean;
  rpcRequests: number;
  tunnelState: string | null;
  reconnecting: boolean;
  timedOut: boolean;
};

export type WritePathKind = "offline-sign-mixnet" | "wallet-proxy-mixnet" | "wallet-rpc" | "unavailable";

export type WritePath = {
  kind: WritePathKind;
  label: string;
  proxyReachable: boolean;
  walletUsesProxy: boolean | null;
};

type HealthBody = {
  ok?: boolean;
  failClosed?: boolean;
  rpcRequests?: number;
  tunnel?: string | { state?: string };
  reconnecting?: boolean;
  sawMarker?: boolean | null;
  recent?: Array<{ marker?: string | null; params?: unknown }>;
};

const HEALTH_TIMEOUT_MS = 10_000;
const MARKER_WAIT_MS = 10_000;
const MARKER_POLL_MS = 400;

const EMPTY_HEALTH: ProxyHealth = {
  reachable: false,
  ok: false,
  failClosed: false,
  rpcRequests: 0,
  tunnelState: null,
  reconnecting: false,
  timedOut: false,
};

export const LOCAL_NETWORK_NOTE =
  "Chrome can block this page from reaching 127.0.0.1 until you allow loopback access. If a prompt appears, allow it, then reload. Start the local proxy first if it is not running.";

export const PERMISSION_WAIT_NOTE = "Waiting for Chrome's local network permission";

export const PROXY_RPC_NEXT_STEP = "Set this network's RPC to http://127.0.0.1:8545";

export async function probeLocalProxyWait(onWaiting?: () => void): Promise<ProxyHealth> {
  const started = Date.now();
  let health = await probeLocalProxy();
  if (!shouldKeepWaitingForProxy({ ...health, elapsedMs: Date.now() - started })) return health;
  onWaiting?.();
  while (shouldKeepWaitingForProxy({ ...health, elapsedMs: Date.now() - started })) {
    await waitForFocusOrDelay();
    health = await probeLocalProxy();
  }
  return health;
}

export async function probeLocalProxy(): Promise<ProxyHealth> {
  const result = await fetchHealth(LOCAL_PROXY_HEALTH);
  if (!result.ok) {
    return { ...EMPTY_HEALTH, timedOut: result.timedOut };
  }
  const body = result.body;
  return {
    reachable: true,
    ok: Boolean(body.ok),
    failClosed: Boolean(body.failClosed),
    rpcRequests: typeof body.rpcRequests === "number" ? body.rpcRequests : 0,
    tunnelState: typeof body.tunnel === "string" ? body.tunnel : (body.tunnel?.state ?? null),
    reconnecting:
      Boolean(body.reconnecting) ||
      tunnelNeedsReconnect(typeof body.tunnel === "string" ? body.tunnel : body.tunnel?.state),
    timedOut: false,
  };
}

export async function switchToBscTestnet(): Promise<void> {
  if (!window.ethereum) throw new Error("No injected EVM wallet found");
  const chainId = (await window.ethereum.request({ method: "eth_chainId" })) as string;
  if (chainId === "0x61") return;
  try {
    await window.ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: "0x61" }],
    });
  } catch (err) {
    const code = walletErrorCode(err);
    if (code === 4001) throw new Error(walletErrorMessage(err));
    if (code !== 4902 && !/unrecognized chain|unknown chain|not added/i.test(walletErrorMessage(err))) {
      throw new Error(walletErrorMessage(err));
    }
    await addBscTestnetChain();
  }
}

export async function addProxyNetwork(): Promise<void> {
  if (!window.ethereum) throw new Error("No injected EVM wallet found");
  try {
    await window.ethereum.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: "0x61",
          chainName: "BNB Smart Chain Testnet",
          nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 },
          rpcUrls: [LOCAL_PROXY_RPC],
          blockExplorerUrls: ["https://testnet.bscscan.com"],
        },
      ],
    });
  } catch (err) {
    throw new Error(walletErrorMessage(err));
  }
}

export async function confirmWalletUsesProxy(): Promise<{ ok: true } | { ok: false; reason: ProxyRefusal }> {
  if (!window.ethereum) return { ok: false, reason: "marker-missing" };
  const health = await probeLocalProxyWait();
  if (!health.reachable) return { ok: false, reason: "unreachable" };
  if (health.reconnecting || tunnelNeedsReconnect(health.tunnelState)) {
    return { ok: false, reason: "tunnel-down" };
  }

  const marker = randomMarkerAddress(crypto.getRandomValues(new Uint8Array(20)));
  try {
    await window.ethereum.request({
      method: "eth_getTransactionCount",
      params: [marker, "latest"],
    });
  } catch (err) {
    if (walletErrorCode(err) === 4100) throw err;
    // The wallet may reject the read after the proxy already saw it, or never send it.
  }

  const deadline = Date.now() + MARKER_WAIT_MS;
  while (Date.now() < deadline) {
    const seen = await proxySawMarker(marker);
    if (seen === "unreachable") return { ok: false, reason: "unreachable" };
    if (seen === "seen") return { ok: true };
    const current = await probeLocalProxy();
    if (current.reachable && (current.reconnecting || tunnelNeedsReconnect(current.tunnelState))) {
      return { ok: false, reason: "tunnel-down" };
    }
    await sleep(MARKER_POLL_MS);
  }
  const latest = await probeLocalProxyWait();
  if (!latest.reachable) return { ok: false, reason: "unreachable" };
  if (latest.reconnecting || tunnelNeedsReconnect(latest.tunnelState)) return { ok: false, reason: "tunnel-down" };
  return { ok: false, reason: "marker-missing" };
}

export function describeWritePath(input: {
  proxyReachable: boolean;
  walletUsesProxy: boolean | null;
  offlineSignLikely: boolean;
  tunnelReconnecting?: boolean;
}): WritePath {
  if (input.offlineSignLikely) {
    return {
      kind: "offline-sign-mixnet",
      label: "Next write: offline sign, then broadcast over Nym.",
      proxyReachable: input.proxyReachable,
      walletUsesProxy: input.walletUsesProxy,
    };
  }
  if (input.walletUsesProxy) {
    return {
      kind: "wallet-proxy-mixnet",
      label: "Next write: MetaMask RPC is the local NullTrace proxy, so the broadcast stays on Nym.",
      proxyReachable: input.proxyReachable,
      walletUsesProxy: true,
    };
  }
  if (input.proxyReachable && input.tunnelReconnecting) {
    return {
      kind: "unavailable",
      label: "The mixnet is slow. Reconnecting, this can take up to 30 seconds.",
      proxyReachable: true,
      walletUsesProxy: input.walletUsesProxy,
    };
  }
  if (input.proxyReachable) {
    return {
      kind: "wallet-rpc",
      label: "Local proxy is reachable. A write is allowed only after the proxy sees a fresh wallet marker.",
      proxyReachable: true,
      walletUsesProxy: input.walletUsesProxy,
    };
  }
  return {
    kind: "unavailable",
    label: "MetaMask cannot sign offline, and the local proxy is not reachable. Start the proxy before writing.",
    proxyReachable: false,
    walletUsesProxy: input.walletUsesProxy,
  };
}

async function addBscTestnetChain(): Promise<void> {
  if (!window.ethereum) throw new Error("No injected EVM wallet found");
  try {
    await window.ethereum.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: "0x61",
          chainName: "BNB Smart Chain Testnet",
          nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 },
          rpcUrls: ["https://bsc-testnet-rpc.publicnode.com"],
          blockExplorerUrls: ["https://testnet.bscscan.com"],
        },
      ],
    });
  } catch (err) {
    throw new Error(walletErrorMessage(err));
  }
}

async function proxySawMarker(marker: string): Promise<"seen" | "missing" | "unreachable"> {
  const result = await fetchHealth(`${LOCAL_PROXY_HEALTH}?marker=${encodeURIComponent(marker)}`);
  if (!result.ok) return "unreachable";
  return markerSeen(result.body, marker) ? "seen" : "missing";
}

async function fetchHealth(url: string): Promise<{ ok: true; body: HealthBody } | { ok: false; timedOut: boolean }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);
  try {
    const response = await fetch(url, proxyFetchInit(controller.signal));
    if (!response.ok) return { ok: false, timedOut: false };
    return { ok: true, body: (await response.json()) as HealthBody };
  } catch (err) {
    const timedOut = err instanceof DOMException && err.name === "AbortError";
    return { ok: false, timedOut };
  } finally {
    window.clearTimeout(timer);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function waitForFocusOrDelay(): Promise<void> {
  return new Promise((resolve) => {
    const finish = () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", finish);
      document.removeEventListener("visibilitychange", onVisible);
      resolve();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") finish();
    };
    const timer = window.setTimeout(finish, 1000);
    window.addEventListener("focus", finish);
    document.addEventListener("visibilitychange", onVisible);
  });
}
