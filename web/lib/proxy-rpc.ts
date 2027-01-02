import { LOCAL_PROXY_HEALTH, LOCAL_PROXY_RPC } from "./constants";
import { markerSeen, randomMarkerAddress } from "./proxy-marker";
import { walletErrorCode, walletErrorMessage } from "./wallet-error";

export type ProxyHealth = {
  reachable: boolean;
  ok: boolean;
  failClosed: boolean;
  rpcRequests: number;
  tunnelState: string | null;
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
  tunnel?: { state?: string };
  sawMarker?: boolean | null;
  recent?: Array<{ marker?: string | null; params?: unknown }>;
};

const HEALTH_TIMEOUT_MS = 2500;
const MARKER_WAIT_MS = 10_000;
const MARKER_POLL_MS = 400;

const EMPTY_HEALTH: ProxyHealth = {
  reachable: false,
  ok: false,
  failClosed: false,
  rpcRequests: 0,
  tunnelState: null,
  timedOut: false,
};

export const LOCAL_NETWORK_NOTE =
  "Chrome can block this page from reaching 127.0.0.1 until you allow local network access. If a prompt appears, allow it, then reload. Start the local proxy first if it is not running.";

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
    tunnelState: body.tunnel?.state ?? null,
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

export async function confirmWalletUsesProxy(): Promise<boolean> {
  if (!window.ethereum) return false;
  const health = await probeLocalProxy();
  if (!health.reachable) return false;

  const marker = randomMarkerAddress(crypto.getRandomValues(new Uint8Array(20)));
  try {
    await window.ethereum.request({
      method: "eth_getTransactionCount",
      params: [marker, "latest"],
    });
  } catch {
    // The wallet may reject the read after the proxy already saw it, or never send it.
  }

  const deadline = Date.now() + MARKER_WAIT_MS;
  while (Date.now() < deadline) {
    if (await proxySawMarker(marker)) return true;
    await sleep(MARKER_POLL_MS);
  }
  return false;
}

export function describeWritePath(input: {
  proxyReachable: boolean;
  walletUsesProxy: boolean | null;
  offlineSignLikely: boolean;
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

async function proxySawMarker(marker: string): Promise<boolean> {
  const result = await fetchHealth(`${LOCAL_PROXY_HEALTH}?marker=${encodeURIComponent(marker)}`);
  if (!result.ok) return false;
  return markerSeen(result.body, marker);
}

async function fetchHealth(url: string): Promise<{ ok: true; body: HealthBody } | { ok: false; timedOut: boolean }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
      targetAddressSpace: "local",
    } as RequestInit);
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
