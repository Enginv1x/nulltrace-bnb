import { createConfig, http, injected } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { PRIMARY_RPC, VIEM_TIMEOUT_MS } from "./constants";
import { mixnetFetch } from "./mix-rpc";

export const wagmiConfig = createConfig({
  chains: [bscTestnet],
  connectors: [injected({ shimDisconnect: true })],
  transports: {
    [bscTestnet.id]: http(PRIMARY_RPC, {
      fetchFn: mixnetFetch as typeof fetch,
      timeout: VIEM_TIMEOUT_MS,
    }),
  },
  ssr: true,
});
