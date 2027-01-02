"use client";

import { useEffect, useState } from "react";
import { LOCAL_NETWORK_NOTE, PERMISSION_WAIT_NOTE, probeLocalProxyWait, type ProxyHealth } from "@/lib/proxy-rpc";

export default function ProxyGuidePage() {
  const [health, setHealth] = useState<ProxyHealth | null>(null);
  const [waitingForPermission, setWaitingForPermission] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let probing = false;
    async function refresh() {
      if (probing) return;
      probing = true;
      try {
        const next = await probeLocalProxyWait(() => {
          if (!cancelled) setWaitingForPermission(true);
        });
        if (!cancelled) {
          setWaitingForPermission(false);
          setHealth(next);
        }
      } finally {
        probing = false;
      }
    }
    void refresh();
    const timer = window.setInterval(() => {
      void refresh();
    }, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  return (
    <div className="space-y-6">
      <section className="panel p-5 sm:p-8">
        <h1 className="text-2xl font-semibold">Local Nym JSON-RPC Proxy</h1>
        <p className="mt-3 max-w-3xl text-sm text-mist">
          Run the drop-in proxy on loopback and point MetaMask’s Custom RPC URL at it. Wallet-originated broadcasts then
          leave through the mixnet instead of a public BSC RPC, covering the path a browser dApp cannot fully control.
        </p>
        <p className="mt-3 font-mono text-xs text-mist">
          {health?.reachable
            ? health.reconnecting
              ? "Proxy reachable. The mixnet is slow. Reconnecting, this can take up to 30 seconds."
              : `Proxy reachable. Tunnel ${health.tunnelState ?? "unknown"}. JSON-RPC requests ${health.rpcRequests}.`
            : "Proxy not reachable at http://127.0.0.1:8545."}
        </p>
        {waitingForPermission ? <p className="mt-2 text-sm text-mist">{PERMISSION_WAIT_NOTE}</p> : null}
        {health && !health.reachable && !waitingForPermission ? (
          <p className="mt-2 text-sm text-mist">{LOCAL_NETWORK_NOTE}</p>
        ) : null}
      </section>

      <section className="panel p-5">
        <h2 className="text-sm font-semibold">Start the proxy</h2>
        <pre className="mt-3 overflow-auto rounded-lg border border-line bg-obsidian p-4 font-mono text-xs text-mix">{`# from the repo root, Node 22+
npm install
npm run start -w proxy

# or build the workspace package, then run the binary
npm run build -w proxy
npx nulltrace-proxy --port 8545 --rpc https://bsc-testnet-rpc.publicnode.com

# live self-test: direct IP vs Nym exit IP + 3 BSC Testnet calls
npm run self-test -w proxy`}</pre>
      </section>

      <section className="panel p-5">
        <h2 className="text-sm font-semibold">Point MetaMask at the mixnet</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-mist">
          <li>Open MetaMask, then Settings, Networks, BNB Smart Chain Testnet.</li>
          <li>
            Set the Custom RPC URL to <code className="font-mono text-cyan">http://127.0.0.1:8545</code>.
          </li>
          <li>Keep chainId 97 and symbol tBNB. NullTrace refuses mainnet 56.</li>
          <li>
            <code className="font-mono text-cyan">eth_chainId</code> and <code className="font-mono text-cyan">net_version</code> are
            answered on loopback so MetaMask can confirm chain 97 without waiting on the mixnet. Other JSON-RPC calls are forwarded
            with fail-closed mixnet routing.
          </li>
        </ol>
      </section>

      <section className="panel p-5">
        <h2 className="text-sm font-semibold">What the proxy guarantees</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-mist">
          <li>
            Initializes <code className="font-mono text-cyan">@nymproject/mix-fetch@3.1.2</code> once per process.
          </li>
          <li>
            Listens on <code className="font-mono text-cyan">127.0.0.1</code> only.
          </li>
          <li>Never falls back to a direct clearnet RPC if the tunnel fails.</li>
          <li>
            <code className="font-mono text-cyan">--self-test</code> checks that the mixnet exit IP differs from the direct IP and runs{" "}
            <code className="font-mono text-cyan">eth_chainId</code>, <code className="font-mono text-cyan">eth_blockNumber</code>, and{" "}
            <code className="font-mono text-cyan">eth_gasPrice</code>.
          </li>
        </ul>
      </section>
    </div>
  );
}
