# NullTrace

I am Victor Ogundele, a network and security engineer in Nigeria. I run ISP networks, and I built NullTrace for the BNB Privacy Hackathon Nym Network Privacy Track.

## Problem

A public BSC RPC sees the client IP on every JSON-RPC call. That is enough to tie wallet, dApp, or agent traffic to a person or a site. NullTrace sends BSC Testnet RPC through the Nym mixnet and fail-closes any direct clearnet bypass.

## How it works

The web console and the local proxy each bring up `@nymproject/mix-fetch@3.1.2` once. `setupMixTunnel()` is one-shot per page or process, so both sides memoize a single promise. viem uses mixFetch with a 60 second timeout because the first request per host is slow.

In the browser, a leak guard wraps `fetch` and `XMLHttpRequest`. Direct calls to known BSC RPC hosts are rejected before a socket opens. CSP `connect-src` omits those hosts. mixFetch does not use `window.fetch`, so mixnet traffic still works.

`NullTraceVault` is a testnet invoice escrow. A merchant creates an invoice, the designated payer locks tUSDT or native tBNB, the merchant releases, and either party can cancel under the contract rules. `MockUSDT` (`tUSDT`) has a 500 token faucet with a one hour cooldown.

The dApp signs with the injected wallet and broadcasts through the mixnet public client. MetaMask can also use the local proxy at `http://127.0.0.1:8545`.

```mermaid
flowchart LR
  Wallet[Wallet or dApp] --> Guard[Fail-closed leak guard]
  Wallet --> Mix[Nym mixFetch]
  Proxy[Local proxy 127.0.0.1:8545] --> Mix
  Mix --> RPC[BSC Testnet RPC]
  Guard -.->|blocked| Direct[Direct BSC RPC]
```

## Flow coverage

| Flow | Path |
| --- | --- |
| BSC JSON-RPC reads and signed broadcasts | Mixnet |
| Local proxy JSON-RPC | Mixnet |
| Mixnet IP echo (`api.ipify.org`) | Mixnet |
| `validator.nymtech.net` topology lookup | Clearnet bootstrap |
| Nym entry gateway WebSocket | Clearnet bootstrap |
| Direct IP echo for the source-IP proof | Clearnet proof |
| Browser-direct BSC RPC | Blocked |

Primary RPC: `https://bsc-testnet-rpc.publicnode.com`. Fallbacks: `https://data-seed-prebsc-1-s1.bnbchain.org:8545`, `https://bsc-testnet.drpc.org`.

Chain: BSC Testnet only (`97` / `0x61`). Deploy scripts abort on mainnet (`56` / `0x38`).

## Run

Node 22+ and Foundry.

```bash
cd contracts && forge test -vvv
npm install
npm test -w proxy
npm run build -w web
npm run dev -w web
npm run start -w proxy
```

Point MetaMask BNB Smart Chain Testnet RPC at `http://127.0.0.1:8545` if you want wallet broadcasts on the mixnet.

## Testnet addresses

Not deployed yet. After a testnet deploy, addresses are written to `web/config/deployment.json`.

| Contract | Address |
| --- | --- |
| MockUSDT (tUSDT) | pending |
| NullTraceVault | pending |

```bash
export PRIVATE_KEY=0x...   # testnet key only; never commit it
./contracts/scripts/deploy-bsc-testnet.sh
```

## Limitations

- Topology lookup and the entry gateway WebSocket are clearnet bootstrap. Nym infrastructure sees the client IP on those two flows.
- A browser dApp cannot rewrite MetaMask's own RPC unless the wallet is pointed at the local proxy.
- NullTrace hides network identity. Addresses, amounts, and invoice memos remain visible on chain.
- Mainnet is out of scope. The app and deploy scripts abort on chain id 56.
- Committed docs use the documentation address `203.0.113.10` for the direct IP. Live IPs stay in the browser session.

Measured mixnet latency and the source-IP proof are in `ROUTING_REPORT.md`.

## License

MIT. Copyright (c) 2026 Victor Ogundele.
