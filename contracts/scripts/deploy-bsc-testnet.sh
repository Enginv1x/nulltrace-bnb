#!/usr/bin/env bash
# Deploy NullTrace contracts to BSC Testnet only. Refuses mainnet (56 / 0x38).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
CONTRACTS="$ROOT/contracts"
OUT_JSON="$ROOT/web/config/deployment.json"
RPC_URL="${BSC_TESTNET_RPC:-https://bsc-testnet-rpc.publicnode.com}"

if [[ -z "${PRIVATE_KEY:-}" ]]; then
  echo "error: set PRIVATE_KEY to a BSC Testnet deployer key (never commit it)" >&2
  exit 1
fi

CHAIN_HEX="$(cast chain-id --rpc-url "$RPC_URL")"
CHAIN_DEC="$(cast to-dec "$CHAIN_HEX")"

if [[ "$CHAIN_DEC" == "56" || "$CHAIN_HEX" == "0x38" ]]; then
  echo "error: RPC reports BSC mainnet (chainId 56 / 0x38). Aborting." >&2
  exit 1
fi

if [[ "$CHAIN_DEC" != "97" ]]; then
  echo "error: RPC chainId is $CHAIN_DEC ($CHAIN_HEX); NullTrace deploys only to BSC Testnet (97 / 0x61)." >&2
  exit 1
fi

echo "RPC $RPC_URL reports chainId $CHAIN_DEC; proceeding with BSC Testnet deploy"

cd "$CONTRACTS"
forge script script/Deploy.s.sol:Deploy \
  --rpc-url "$RPC_URL" \
  --broadcast \
  --private-key "$PRIVATE_KEY" \
  --slow

BROADCAST="$CONTRACTS/broadcast/Deploy.s.sol/97/run-latest.json"
if [[ ! -f "$BROADCAST" ]]; then
  echo "error: missing broadcast file $BROADCAST" >&2
  exit 1
fi

python3 - "$BROADCAST" "$OUT_JSON" "$RPC_URL" <<'PY'
import json, sys, datetime
broadcast_path, out_path, rpc = sys.argv[1], sys.argv[2], sys.argv[3]
with open(broadcast_path) as f:
    data = json.load(f)

mock = vault = None
deployer = None
for tx in data.get("transactions", []):
    name = tx.get("contractName")
    addr = tx.get("contractAddress")
    if name == "MockUSDT":
        mock = addr
    elif name == "NullTraceVault":
        vault = addr
    if deployer is None:
        deployer = tx.get("transaction", {}).get("from")

if not mock or not vault:
    raise SystemExit("could not find MockUSDT and NullTraceVault in broadcast output")

payload = {
    "chainId": 97,
    "network": "bsc-testnet",
    "rpc": rpc,
    "fallbackRpcs": [
        "https://data-seed-prebsc-1-s1.bnbchain.org:8545",
        "https://bsc-testnet.drpc.org",
    ],
    "mockUsdt": mock,
    "nullTraceVault": vault,
    "deployer": deployer,
    "deployed": True,
    "deployedAt": datetime.datetime.utcnow().replace(microsecond=0).isoformat() + "Z",
}
with open(out_path, "w") as f:
    json.dump(payload, f, indent=2)
    f.write("\n")
print(f"wrote {out_path}")
print(json.dumps(payload, indent=2))
PY
