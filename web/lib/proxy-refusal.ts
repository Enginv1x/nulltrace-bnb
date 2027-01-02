export type ProxyRefusal = "unreachable" | "marker-missing" | "tunnel-down";

export function proxyRefusalMessage(reason: ProxyRefusal): string {
  if (reason === "unreachable") {
    return "The local proxy at http://127.0.0.1:8545 did not answer. Allow loopback access if Chrome asks, and start the proxy if it is not running.";
  }
  if (reason === "tunnel-down") {
    return "The mixnet is slow or reconnecting. Retry in a few seconds.";
  }
  return "The proxy is running, but it did not see this wallet request. MetaMask is not sending this wallet's BSC Testnet RPC through the proxy.";
}

export function tunnelNeedsReconnect(state: string | null | undefined): boolean {
  return state != null && state !== "ready";
}
