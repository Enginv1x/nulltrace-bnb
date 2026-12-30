export const PRIMARY_RPC = "https://bsc-testnet-rpc.publicnode.com";
export const FALLBACK_RPCS = [
  "https://data-seed-prebsc-1-s1.bnbchain.org:8545",
  "https://bsc-testnet.drpc.org",
] as const;
export const ALL_RPCS = [PRIMARY_RPC, ...FALLBACK_RPCS] as const;

export const BSC_RPC_HOSTS = [
  "bsc-testnet-rpc.publicnode.com",
  "data-seed-prebsc-1-s1.bnbchain.org",
  "bsc-testnet.drpc.org",
  "bsc-dataseed.bnbchain.org",
] as const;

export const IP_ECHO_URL = "https://api.ipify.org?format=json";
export const NYM_VALIDATOR_HOST = "validator.nymtech.net";
export const NYM_DESCRIBED_NODES_URL = "https://validator.nymtech.net/api/v1/nym-nodes/described";
export const LOCAL_PROXY_RPC = "http://127.0.0.1:8545";
export const LOCAL_PROXY_HEALTH = "http://127.0.0.1:8545/health";

export const VIEM_TIMEOUT_MS = 60_000;
