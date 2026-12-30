# Latency benchmark

Recorded: 2026-12-30T07:23:57.954Z
Primary RPC: https://bsc-testnet-rpc.publicnode.com
Samples per flow: 20
Tunnel setup: 9915 ms

Sample 1 of each series is treated as cold. Samples 2-N are warm.

| Flow | Mixnet cold | Mixnet warm median | Mixnet warm p95 | Clearnet cold | Clearnet warm median | Clearnet warm p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| eth_chainId | 23613 | 759 | 2888 | 130 | 52 | 284 |
| eth_getBalance | 2166 | 590 | 3669 | 343 | 115 | 262 |
| eth_call vaultStats | 790 | 728 | 2823 | 310 | 119 | 249 |
| eth_getTransactionReceipt | 764 | 805 | 2913 | 161 | 90 | 153 |
