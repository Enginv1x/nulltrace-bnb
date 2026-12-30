import { LOCAL_PROXY_HEALTH, LOCAL_PROXY_RPC } from "./constants";

export type ProxyHealth = {
  reachable: boolean;
  ok: boolean;
  failClosed: boolean;
  rpcRequests: number;
  tunnelState: string | null;
};

export type WritePathKind = "offline-sign-mixnet" | "wallet-proxy-mixnet" | "wallet-rpc" | "unavailable";

export type WritePath = {
  kind: WritePathKind;
  label: string;
  proxyReachable: boolean;
  walletUsesProxy: boolean | null;
};

const EMPTY_HEALTH: ProxyHealth = {
  reachable: false,
  ok: false,
  failClosed: false,
  rpcRequests: 0,
  tunnelState: null,
};

export async function probeLocalProxy(): Promise<ProxyHealth> {
  try {
    const response = await fetch(LOCAL_PROXY_HEALTH, { method: "GET", cache: "no-store" });
    if (!response.ok) return EMPTY_HEALTH;
    const body = (await response.json()) as {
      ok?: boolean;
      failClosed?: boolean;
      rpcRequests?: number;
      tunnel?: { state?: string };
    };
    return {
      reachable: true,
      ok: Boolean(body.ok),
      failClosed: Boolean(body.failClosed),
      rpcRequests: typeof body.rpcRequests === "number" ? body.rpcRequests : 0,
      tunnelState: body.tunnel?.state ?? null,
    };
  } catch {
    return EMPTY_HEALTH;
  }
}

export async function addProxyNetwork(): Promise<void> {
  if (!window.ethereum) throw new Error("No injected EVM wallet found");
  await window.ethereum.request({
    method: "wallet_addEthereumChain",
    params: [
      {
        chainId: "0x61",
        chainName: "BSC Testnet (NullTrace proxy)",
        nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 },
        rpcUrls: [LOCAL_PROXY_RPC],
        blockExplorerUrls: ["https://testnet.bscscan.com"],
      },
    ],
  });
}

export async function detectWalletUsesProxy(): Promise<boolean | null> {
  if (!window.ethereum) return null;
  const before = await probeLocalProxy();
  if (!before.reachable) return false;
  try {
    await window.ethereum.request({ method: "eth_chainId" });
  } catch {
    return null;
  }
  await new Promise((resolve) => window.setTimeout(resolve, 250));
  const after = await probeLocalProxy();
  if (!after.reachable) return false;
  return after.rpcRequests > before.rpcRequests;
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
      label: "Local proxy is reachable, but MetaMask is not using it yet. Add the NullTrace proxy network before writing.",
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
