# NullTrace Routing Report

Verified against live Nym mixnet and BSC Testnet (`chainId 97` / `0x61`) on 28 December 2026.

Live detected IPs are shown only in the browser session. The table below uses `203.0.113.10` as a documentation stand-in for the client IP.

## 1. Outbound flow inventory

| Flow | Path | Notes |
| --- | --- | --- |
| BSC JSON-RPC (`eth_*`) from the web console | Mixnet | viem transport, `fetchFn = mixFetch`, timeout 60s |
| Signed transaction broadcast | Mixnet | Raw tx sent with the mixnet public client when the wallet can sign offline |
| Wallet `eth_sendTransaction` fallback | Wallet RPC | Used with a stock MetaMask install; point MetaMask at the local proxy to keep that hop on Nym |
| Local proxy JSON-RPC (`127.0.0.1:8545`) | Mixnet | Fail-closed, no clearnet fallback |
| Mixnet IP echo `https://api.ipify.org?format=json` | Mixnet | Source-IP proof |
| `https://validator.nymtech.net` topology lookup | Clearnet bootstrap | Required before mixnet traffic exists |
| Nym entry gateway WebSocket | Clearnet bootstrap | Observed gateway: `wss://exits-nl-19.aurorasky.org:9001/` |
| Direct IP echo for comparison | Clearnet proof | Session-only; committed value is `203.0.113.10` |
| Same-origin `/api/clearnet-rpc` | Clearnet baseline | Read-only allowlist: `eth_chainId`, `eth_blockNumber`, `eth_getBalance`, `eth_call` |
| Browser-direct BSC RPC | Blocked | JS leak guard blocks the host; CSP `connect-src` omits it |

## 2. Source-IP proof

| Observation | Address |
| --- | --- |
| Direct / client IP (documentation) | `203.0.113.10` |
| Nym mixnet exit IP (live) | `152.53.82.11` |
| Differ | yes |

`npm run self-test -w proxy` confirmed `ipsDiffer: true` and tunnel state `ready`. The live client IP from the verification host is omitted here.

## 3. Latency

Proxy self-test, mixnet, primary RPC `https://bsc-testnet-rpc.publicnode.com`:

| Call | Latency |
| --- | ---: |
| `eth_chainId` (first request after tunnel setup) | 16948 ms |
| `eth_blockNumber` (warm) | 388 ms |
| `eth_gasPrice` (warm) | 806 ms |

The first request per host can take several seconds. NullTrace sets the viem timeout to 60s.

### Four-flow latency benchmark (live, warm mixnet)

Primary RPC: `https://bsc-testnet-rpc.publicnode.com`. Mixnet warmup `eth_chainId` took 12253 ms. Direct numbers are latency only.

| Flow | Direct (ms) | Nym mixnet (ms) |
| --- | ---: | ---: |
| `eth_blockNumber` + `eth_gasPrice` | 219 | 1180 |
| `eth_getBalance` | 45 | 626 |
| `eth_call` | 34 | 2084 |
| `eth_estimateGas` | 30 | 778 |

## 4. Fail-closed proof

- Proxy unit tests reject direct BSC RPC hosts and refuse mixnet failure fallback.
- The web console Simulate Clearnet Leak button issues `fetch(https://bsc-testnet-rpc.publicnode.com)` and records `BLOCKED LEAK`.
- CSP `connect-src` allows `https://validator.nymtech.net`, `https://api.ipify.org`, `wss:`, and `'self'`. BSC RPC hosts are omitted.

## 5. Deployed contracts and mixnet invoice check

Deployed 29 December 2026 on BSC Testnet. Source is an exact match on Sourcify. BscScan source verification needs an API key, so it was not submitted.

| Contract | Address | Deploy tx |
| --- | --- | --- |
| MockUSDT | `0xB39C0ACb7F0e8200966d837415f35Fc5c5B1Bc1b` | `0xfbd5eb1fef61999eb8adfcfaf6facaeb0a1da15d67486f4e6cab4dad6935748c` |
| NullTraceVault | `0xCB7C1cA758A2d3d1BbCB81a3fD756dBc395F4Bac` | `0x72f1a57354445137b1429a686c17b586154d02de80d2e5ae896b28559c0fccc8` |

The invoice flow below was signed locally and sent with `@nymproject/mix-fetch@3.1.2` to `https://bsc-testnet-rpc.publicnode.com`. Tunnel setup took 4475 ms. The first mixnet `eth_chainId` took 16297 ms and returned `0x61`. Later calls are the measured mixnet latency for that RPC.

| Step | Tx | Send (ms) | Receipt (ms) | Result |
| --- | --- | ---: | ---: | --- |
| Faucet drip | `0xf0073c030cdbe4326e541e7f246fbeb333fa02bd49702f6441957a559eb0045f` | 2333 | 1104 | 500 tUSDT minted |
| Create invoice 1 | `0x06cef3f19f8772fd0ab0dd022c88738493464a72ad6de2947a91b14554c0209a` | 735 | 686 | 25 tUSDT invoice opened |
| Approve vault | `0x32d10526e47f9133b351fff9a56a28758bd675205d142ab78d44d8916e27599d` | 1148 | 856 | 25 tUSDT allowance |
| Deposit (`payInvoice`) | `0x2f7a2e36c9401de0db39d9f0575955e04ccdc13b54227477f0049af96e3f3d8c` | 828 | 604 | invoice status Paid |

| Read | Latency (ms) | Value |
| --- | ---: | --- |
| `invoiceCount` | 724 | 1 |
| `getInvoice(1)` | 645 | status Paid, amount 25 tUSDT |
| `vaultStats` | 745 | invoiceCount 1, paidCount 1 |
| payer `balanceOf` | 2710 | 475 tUSDT |
| vault `balanceOf` | 693 | 25 tUSDT |

## 6. How to reproduce

```bash
npm run self-test -w proxy
npm run start -w proxy
```

Open the web console, wait for Protected via Nym IPR, then run Simulate Clearnet Leak, Source-IP Proof, and the four-flow benchmark.
