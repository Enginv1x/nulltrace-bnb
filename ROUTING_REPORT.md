# NullTrace Routing Report

Verified against live Nym mixnet and BSC Testnet (`chainId 97` / `0x61`) on 28 December 2026.

Committed documents use RFC 5737 documentation addresses for the client IP. Live detected IPs are shown only in the browser session.

## 1. Outbound flow inventory

| Flow | Path | Notes |
| --- | --- | --- |
| BSC JSON-RPC (`eth_*`) from the web console | Mixnet | viem transport, `fetchFn = mixFetch`, timeout 60s |
| Signed transaction broadcast | Mixnet | Raw tx sent with the mixnet public client |
| Local proxy JSON-RPC (`127.0.0.1:8545`) | Mixnet | Fail-closed, no clearnet fallback |
| Mixnet IP echo `https://api.ipify.org?format=json` | Mixnet | Source-IP proof |
| `https://validator.nymtech.net` topology lookup | Clearnet bootstrap | Required before mixnet traffic exists |
| Nym entry gateway WebSocket | Clearnet bootstrap | Observed gateway: `wss://exits-nl-19.aurorasky.org:9001/` |
| Direct IP echo for comparison | Clearnet proof | Session-only; committed value is `203.0.113.10` |
| Browser-direct BSC RPC | Blocked | JS leak guard and CSP `connect-src` omission |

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

## 5. How to reproduce

```bash
npm run self-test -w proxy
npm run start -w proxy
```

Open the web console, wait for Protected via Nym IPR, then run Simulate Clearnet Leak, Source-IP Proof, and the four-flow benchmark.
