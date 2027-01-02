export type ProxyRefusal = "unreachable" | "marker-missing" | "tunnel-down";

export function proxyRefusalMessage(reason: ProxyRefusal): string {
  if (reason === "unreachable") {
    return "The local proxy at http://127.0.0.1:8545 did not answer. Allow loopback access if Chrome asks, and start the proxy if it is not running.";
  }
  if (reason === "tunnel-down") {
    return "The mixnet is slow. Reconnecting, this can take up to 30 seconds.";
  }
  return "The proxy is running, but it did not see this wallet request. MetaMask is not sending this wallet's BSC Testnet RPC through the proxy.";
}

export function tunnelNeedsReconnect(state: string | null | undefined): boolean {
  return state != null && state !== "ready";
}

export function writePathMessage(input: {
  proxyReachable: boolean;
  tunnelState: string | null;
  markerSeen: boolean | null;
}): string {
  if (!input.proxyReachable) return proxyRefusalMessage("unreachable");
  if (tunnelNeedsReconnect(input.tunnelState)) return proxyRefusalMessage("tunnel-down");
  if (input.markerSeen === false) return proxyRefusalMessage("marker-missing");
  return "Local proxy is reachable. A write is allowed only after the proxy sees a fresh wallet marker.";
}
