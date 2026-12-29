export default function ProxyGuidePage() {
  return (
    <div className="space-y-6">
      <section className="panel p-5 sm:p-8">
        <h1 className="text-2xl font-semibold">Local Nym JSON-RPC Proxy</h1>
        <p className="mt-3 max-w-3xl text-sm text-mist">
          Run the drop-in proxy on loopback and point MetaMask’s Custom RPC URL at it. Wallet-originated broadcasts then
          leave through the mixnet instead of a public BSC RPC, covering the path a browser dApp cannot fully control.
        </p>
      </section>

      <section className="panel p-5">
        <h2 className="text-sm font-semibold">Start the proxy</h2>
        <pre className="mt-3 overflow-auto rounded-lg border border-line bg-obsidian p-4 font-mono text-xs text-mix">{`# from the repo root, Node 22+
npm install
npm run start -w proxy

# or after building the workspace package
npx nulltrace-proxy --port 8545 --rpc https://bsc-testnet-rpc.publicnode.com

# live self-test: direct IP vs Nym exit IP + 3 BSC Testnet calls
npm run self-test -w proxy`}</pre>
      </section>

      <section className="panel p-5">
        <h2 className="text-sm font-semibold">Point MetaMask at the mixnet</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-mist">
          <li>Open MetaMask → Settings → Networks → BNB Smart Chain Testnet.</li>
          <li>
            Set the Custom RPC URL to <span className="font-mono text-cyan">http://127.0.0.1:8545</span>.
          </li>
          <li>Keep chainId 97 / symbol tBNB. NullTrace refuses mainnet 56.</li>
          <li>Every JSON-RPC POST is forwarded with fail-closed mixnet routing; stdout logs method, latency, and tunnel state.</li>
        </ol>
      </section>

      <section className="panel p-5">
        <h2 className="text-sm font-semibold">What the proxy guarantees</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-mist">
          <li>Initializes `@nymproject/mix-fetch@3.1.2` once per process.</li>
          <li>Listens on `127.0.0.1` only.</li>
          <li>Never falls back to a direct clearnet RPC if the tunnel fails.</li>
          <li>`--self-test` checks that the mixnet exit IP differs from the direct IP and runs `eth_chainId`, `eth_blockNumber`, and `eth_gasPrice`.</li>
        </ul>
      </section>
    </div>
  );
}
