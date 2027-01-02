# NullTrace

**Live demo:** [https://nulltrace-bnb.vercel.app](https://nulltrace-bnb.vercel.app)

The landing page is the before-and-after view. The live console is at [/console](https://nulltrace-bnb.vercel.app/console).

I am Victor Ogundele, a network and security engineer in Nigeria. I run ISP networks, and I built NullTrace for the BNB Privacy Hackathon Nym Network Privacy Track.

## Problem

A public BSC RPC sees the client IP on every JSON-RPC call. That is enough to tie wallet, dApp, or agent traffic to a person or a site. NullTrace sends BSC Testnet RPC through the Nym mixnet and fail-closes any direct clearnet bypass. RPC providers never see the client IP. Nym bootstrap still reveals that IP to the entry gateway.

## How it works

The web console and the local proxy each bring up `@nymproject/mix-fetch@3.1.2` once. `setupMixTunnel()` is one-shot per page or process, so both sides memoize a single promise. viem uses mixFetch with a 60 second timeout because the first request per host is slow.

In the browser, a leak guard wraps `fetch` and `XMLHttpRequest`. Direct calls to known BSC RPC hosts are rejected before a socket opens. CSP `connect-src` omits those hosts. mixFetch does not use `window.fetch`, so mixnet traffic still works.

`NullTraceVault` is a testnet invoice escrow. A merchant creates an invoice, the designated payer locks tUSDT or native tBNB, the merchant releases, and either party can cancel under the contract rules. `MockUSDT` (`tUSDT`) has a 500 token faucet with a one hour cooldown.

Reads always go through the mixnet public client. If the injected wallet supports `eth_signTransaction`, the dApp signs offline and broadcasts the raw transaction over Nym. MetaMask does not offer that method to dApps. In that case NullTrace asks the wallet for `eth_getTransactionCount` on a fresh random address, then polls the local proxy until that address shows up in the proxy request log. A write goes ahead only after the proxy confirms it saw that marker. If the marker never arrives, the write is refused.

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
| Local proxy `eth_chainId` and `net_version` | Answered on `127.0.0.1` so MetaMask can confirm chain 97 without a mixnet round trip |
| Other local proxy JSON-RPC | Mixnet |
| Mixnet IP echo (`api.ipify.org`) | Mixnet |
| `validator.nymtech.net` topology lookup | Clearnet bootstrap |
| Nym entry gateway WebSocket | Clearnet bootstrap |
| Direct IP echo for the source-IP proof | Clearnet proof |
| Same-origin `/api/clearnet-rpc` benchmark baseline | Clearnet, read-only allowlist |
| Browser-direct BSC RPC | Blocked |

Primary RPC: `https://bsc-testnet-rpc.publicnode.com`. Fallbacks: `https://data-seed-prebsc-1-s1.bnbchain.org:8545`, `https://bsc-testnet.drpc.org`.

Chain: BSC Testnet only (`97` / `0x61`). Deploy scripts abort on mainnet (`56` / `0x38`).

## Evidence

Recorded 30 December 2026. Full files are in `docs/evidence/`.

Leak audit against the local console: browser-direct BSC RPC requests = 0. Hosts contacted were the app origin, `validator.nymtech.net`, and the Nym entry gateway websocket. CSP `connect-src` blocked `https://bsc-testnet-rpc.publicnode.com/`.

Latency benchmark, 20 samples per flow, tunnel setup 9915 ms:

| Flow | Mixnet warm median | Mixnet warm p95 | Clearnet warm median | Clearnet warm p95 |
| --- | ---: | ---: | ---: | ---: |
| `eth_chainId` | 759 ms | 2888 ms | 52 ms | 284 ms |
| `eth_getBalance` | 590 ms | 3669 ms | 115 ms | 262 ms |
| `eth_call vaultStats` | 728 ms | 2823 ms | 119 ms | 249 ms |
| `eth_getTransactionReceipt` | 805 ms | 2913 ms | 90 ms | 153 ms |

The first mixnet `eth_chainId` after tunnel setup took 23613 ms. Later mixnet calls stay well above the clearnet baseline.

Exit attribution uses `https://validator.nymtech.net/api/v1/nym-nodes/described`. A live lookup of exit IP `94.72.140.183` matched identity `DYS4pwgTxKznx93mWCTsmJKXHgDDwdS3N4urXyngDn6B`, country BG, `exit_ipr: true`.

## Run

Node 22+ and Foundry.

```bash
git clone https://github.com/Enginv1x/nulltrace-bnb.git
cd nulltrace-bnb
cd contracts && forge test -vvv
npm install
npm test -w proxy
npm run build -w web
npm run start -w web
npm run leak-audit
npm run latency-bench
npm run build -w proxy
npx nulltrace-proxy
```

Point MetaMask BNB Smart Chain Testnet RPC at `http://127.0.0.1:8545` if you want wallet broadcasts on the mixnet.

## Testnet addresses

Deployed on BSC Testnet (chain 97) on 29 December 2026. Addresses are in `web/config/deployment.json`. Sourcify reports an exact match for both contracts. BscScan verification was skipped because the Etherscan API key is not available.

| Contract | Address | BscScan testnet |
| --- | --- | --- |
| MockUSDT (tUSDT) | `0xB39C0ACb7F0e8200966d837415f35Fc5c5B1Bc1b` | https://testnet.bscscan.com/address/0xB39C0ACb7F0e8200966d837415f35Fc5c5B1Bc1b |
| NullTraceVault | `0xCB7C1cA758A2d3d1BbCB81a3fD756dBc395F4Bac` | https://testnet.bscscan.com/address/0xCB7C1cA758A2d3d1BbCB81a3fD756dBc395F4Bac |

Deploy transactions: [MockUSDT](https://testnet.bscscan.com/tx/0xfbd5eb1fef61999eb8adfcfaf6facaeb0a1da15d67486f4e6cab4dad6935748c), [NullTraceVault](https://testnet.bscscan.com/tx/0x72f1a57354445137b1429a686c17b586154d02de80d2e5ae896b28559c0fccc8).

```bash
export PRIVATE_KEY=0x...   # testnet key only; never commit it
./contracts/scripts/deploy-bsc-testnet.sh
```

## Limitations

- Topology lookup and the entry gateway WebSocket are clearnet bootstrap. Nym infrastructure sees the client IP on those two flows.
- A browser dApp cannot rewrite MetaMask's own RPC unless the wallet is pointed at the local proxy.
- MetaMask does not support `eth_signTransaction`. Offline signing is tried first. If that fails, NullTrace asks MetaMask for the transaction count of a fresh random address and waits up to about 10 seconds for the local proxy to report that exact marker. The write is refused if the proxy cannot confirm it. A cached `eth_chainId` is not treated as proof.
- If the wallet is not on chain 97, the vault offers Switch to BSC Testnet. The switch uses `wallet_switchEthereumChain`, and falls back to `wallet_addEthereumChain` only when the wallet does not know chain 97. A fresh wallet then gets the public testnet RPC, so the next step is to set that network RPC to `http://127.0.0.1:8545`. Writes still abort on BSC mainnet.
- MetaMask may keep an existing chain 97 entry with a public RPC. If the marker never shows up, set the Custom RPC URL to `http://127.0.0.1:8545` by hand.
- Chrome may block the HTTPS vault page from calling `http://127.0.0.1:8545` until loopback access is allowed. The health check asks for the loopback address space, times out instead of hanging, and keeps retrying for about 30 seconds, or until the page regains focus, while it waits for that permission.
- MetaMask, through Blockaid, currently shows a malicious-site warning on this new vercel.app domain. That warning is a false positive and has been reported. The app is testnet-only and never asks for a seed phrase.
- The proxy answers `eth_chainId` and `net_version` locally. Those two replies are fixed chain 97 values, not mixnet reads. Every other method still goes through the mixnet and fail-closes if the tunnel is down.
- `@nymproject/mix-tunnel` documents `setupMixTunnel` as a process singleton, and `disconnectMixTunnel` leaves the WASM unusable until reload. The proxy CLI therefore supervises a worker process. If the tunnel enters `failed` or `shutdown`, the worker exits and the supervisor starts a new worker with backoff. `/health` reports the tunnel state, and the page shows reconnecting to the mixnet while that state is not ready. Requests stay fail-closed during the gap.
- A refused write says whether the proxy did not answer, the mixnet tunnel is down, or the proxy never saw the wallet marker.
- After a chain or RPC change, MetaMask can return unauthorized (4100) on the first write. The vault calls `wallet_requestPermissions` so MetaMask shows the permission prompt, re-reads the accounts, and retries that write once. If MetaMask still refuses, the page shows Reconnect wallet.
- If a broadcast returns `txpool is full`, `already known`, or `replacement transaction underpriced`, the vault waits for the receipt instead of printing the signed transaction. A retry is offered only when no receipt appears and the nonce has not advanced.
- mixFetch requests do not appear in a browser HAR. The leak audit HAR therefore shows bootstrap and origin traffic, not the mixnet hops themselves.
- NullTrace hides network identity. Addresses, amounts, and invoice memos remain visible on chain.
- Mainnet is out of scope. The app and deploy scripts abort on chain id 56.
- Live IPs stay in the browser session.

Measured mixnet latency and the source-IP proof are in `ROUTING_REPORT.md`. Recorded leak-audit and latency numbers are in `docs/evidence/`.

## License

MIT. Copyright (c) 2026 Victor Ogundele.
