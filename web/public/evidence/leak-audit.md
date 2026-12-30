# Leak audit

Recorded: 2026-12-30T07:23:29.508Z
Target: http://127.0.0.1:3000
Browser-direct BSC RPC requests: 0

| Host | Class | Count |
| --- | --- | ---: |
|  | other | 1 |
| 127.0.0.1:3000 | own origin | 25 |
| exit-node.finland-1.nym.cat:9001 | Nym bootstrap/gateway | 2 |
| validator.nymtech.net | Nym bootstrap/gateway | 7 |

## CSP

- connect-src blocked https://bsc-testnet-rpc.publicnode.com/
- connect-src blocked https://bsc-testnet-rpc.publicnode.com/
