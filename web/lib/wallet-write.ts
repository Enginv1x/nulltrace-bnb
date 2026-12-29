import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  type Address,
  type Hash,
  type WalletClient,
} from "viem";
import { bscTestnet } from "viem/chains";
import { PRIMARY_RPC, VIEM_TIMEOUT_MS } from "./constants";
import { mixnetFetch } from "./mix-rpc";

export const mixnetPublicClient = createPublicClient({
  chain: bscTestnet,
  transport: http(PRIMARY_RPC, {
    fetchFn: mixnetFetch as typeof fetch,
    timeout: VIEM_TIMEOUT_MS,
  }),
});

export function getInjectedWalletClient(): WalletClient | null {
  if (typeof window === "undefined" || !window.ethereum) return null;
  return createWalletClient({
    chain: bscTestnet,
    transport: custom(window.ethereum),
  });
}

export async function ensureBscTestnet(): Promise<void> {
  if (!window.ethereum) throw new Error("No injected EVM wallet found");
  const chainId = (await window.ethereum.request({ method: "eth_chainId" })) as string;
  if (chainId === "0x38") {
    throw new Error("Wallet is on BSC mainnet (56). Switch to BSC Testnet (97).");
  }
  if (chainId !== "0x61") {
    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: "0x61" }],
      });
    } catch {
      await window.ethereum.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: "0x61",
            chainName: "BNB Smart Chain Testnet",
            nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 },
            rpcUrls: [PRIMARY_RPC],
            blockExplorerUrls: ["https://testnet.bscscan.com"],
          },
        ],
      });
    }
  }
}

export async function sendMixnetContractTx(opts: {
  account: Address;
  to: Address;
  data: `0x${string}`;
  value?: bigint;
}): Promise<Hash> {
  await ensureBscTestnet();
  const wallet = getInjectedWalletClient();
  if (!wallet) throw new Error("Connect an injected wallet first");

  const nonce = await mixnetPublicClient.getTransactionCount({ address: opts.account });
  const gas = await mixnetPublicClient.estimateGas({
    account: opts.account,
    to: opts.to,
    data: opts.data,
    value: opts.value ?? 0n,
  });
  const fees = await mixnetPublicClient.estimateFeesPerGas();

  try {
    const signed = await wallet.signTransaction({
      account: opts.account,
      chain: bscTestnet,
      to: opts.to,
      data: opts.data,
      value: opts.value ?? 0n,
      nonce,
      gas,
      maxFeePerGas: fees.maxFeePerGas,
      maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
    });
    return await mixnetPublicClient.sendRawTransaction({ serializedTransaction: signed });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Wallet could not sign offline (${message}). Point MetaMask Custom RPC to http://127.0.0.1:8545 so broadcasts stay on the Nym mixnet, then retry.`,
    );
  }
}

declare global {
  interface Window {
    ethereum?: {
      request: (args: { method: string; params?: unknown }) => Promise<unknown>;
    };
  }
}
