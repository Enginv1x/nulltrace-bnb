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
import { recordFlow } from "./flow-log";
import { mixnetFetch } from "./mix-rpc";
import { addProxyNetwork, detectWalletUsesProxy, probeLocalProxy } from "./proxy-rpc";

export const mixnetPublicClient = createPublicClient({
  chain: bscTestnet,
  transport: http(PRIMARY_RPC, {
    fetchFn: mixnetFetch as typeof fetch,
    timeout: VIEM_TIMEOUT_MS,
  }),
});

export function hasInjectedWallet(): boolean {
  return typeof window !== "undefined" && Boolean(window.ethereum);
}

export function getInjectedWalletClient(): WalletClient | null {
  if (!hasInjectedWallet()) return null;
  return createWalletClient({
    chain: bscTestnet,
    transport: custom(window.ethereum!),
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
      await addProxyNetwork();
    }
  }
}

function errorCode(err: unknown): number | undefined {
  let current: unknown = err;
  for (let i = 0; i < 5 && current && typeof current === "object"; i += 1) {
    if ("code" in current && typeof (current as { code: unknown }).code === "number") {
      return (current as { code: number }).code;
    }
    current = "cause" in current ? (current as { cause: unknown }).cause : undefined;
  }
  return undefined;
}

function errorText(err: unknown): string {
  if (err instanceof Error) {
    const cause = "cause" in err && err.cause instanceof Error ? ` ${err.cause.message}` : "";
    return `${err.message}${cause}`;
  }
  return String(err);
}

function isUserRejected(err: unknown): boolean {
  const code = errorCode(err);
  return code === 4001 || /user rejected|rejected the request|denied transaction/i.test(errorText(err));
}

async function sendViaWalletRpc(opts: {
  account: Address;
  to: Address;
  data: `0x${string}`;
  value?: bigint;
  gas: bigint;
  maxFeePerGas: bigint;
  maxPriorityFeePerGas: bigint;
}): Promise<Hash> {
  const wallet = getInjectedWalletClient();
  if (!wallet) throw new Error("Connect an injected wallet first");

  const health = await probeLocalProxy();
  if (health.reachable) {
    try {
      await addProxyNetwork();
    } catch (err) {
      if (isUserRejected(err)) throw new Error("Wallet rejected the NullTrace proxy network request.");
    }
  }

  const usesProxy = await detectWalletUsesProxy();
  if (!usesProxy) {
    throw new Error(
      "MetaMask cannot sign offline, and its RPC is not the local NullTrace proxy. Start the proxy, add the NullTrace proxy network, and retry.",
    );
  }

  const started = performance.now();
  try {
    const hash = await wallet.sendTransaction({
      account: opts.account,
      chain: bscTestnet,
      to: opts.to,
      data: opts.data,
      value: opts.value ?? 0n,
      gas: opts.gas,
      maxFeePerGas: opts.maxFeePerGas,
      maxPriorityFeePerGas: opts.maxPriorityFeePerGas,
    });
    recordFlow({
      method: "eth_sendTransaction",
      host: "127.0.0.1:8545",
      transport: "NYM MIXNET",
      latencyMs: Math.round(performance.now() - started),
      detail: "wallet broadcast through the local NullTrace proxy",
    });
    return hash;
  } catch (sendErr) {
    if (isUserRejected(sendErr)) {
      throw new Error("Wallet rejected the transaction.");
    }
    throw new Error(errorText(sendErr));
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
    const started = performance.now();
    const hash = await mixnetPublicClient.sendRawTransaction({ serializedTransaction: signed });
    recordFlow({
      method: "eth_sendRawTransaction",
      host: "bsc-testnet-rpc.publicnode.com",
      transport: "NYM MIXNET",
      latencyMs: Math.round(performance.now() - started),
      detail: "offline wallet signature, mixnet broadcast",
    });
    return hash;
  } catch (err) {
    if (isUserRejected(err)) {
      throw new Error("Wallet rejected the signature request.");
    }
    return sendViaWalletRpc({
      account: opts.account,
      to: opts.to,
      data: opts.data,
      value: opts.value,
      gas,
      maxFeePerGas: fees.maxFeePerGas,
      maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
    });
  }
}

declare global {
  interface Window {
    ethereum?: {
      request: (args: { method: string; params?: unknown }) => Promise<unknown>;
    };
  }
}
