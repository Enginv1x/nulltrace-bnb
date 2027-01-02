import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  type Address,
  type Hash,
  type Hex,
  type WalletClient,
} from "viem";
import {
  canRetryBroadcast,
  hashSignedTransaction,
  isRecoverableBroadcastError,
} from "./broadcast-recovery";
import { bscTestnet } from "viem/chains";
import { PRIMARY_RPC, VIEM_TIMEOUT_MS } from "./constants";
import { recordFlow } from "./flow-log";
import { mixnetFetch } from "./mix-rpc";
import { confirmWalletUsesProxy, probeLocalProxyWait, proxyRefusalMessage, switchToBscTestnet, tunnelNeedsReconnect } from "./proxy-rpc";
import { isUnauthorized, isUserRejected, walletErrorMessage } from "./wallet-error";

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
    await switchToBscTestnet();
    const next = (await window.ethereum.request({ method: "eth_chainId" })) as string;
    if (next === "0x38") {
      throw new Error("Wallet is on BSC mainnet (56). Switch to BSC Testnet (97).");
    }
    if (next !== "0x61") {
      throw new Error("Wallet is not on BSC Testnet (97).");
    }
  }
}

async function sendViaWalletRpc(opts: {
  account: Address;
  to: Address;
  data: `0x${string}`;
  value?: bigint;
  gas: bigint;
  maxFeePerGas: bigint;
  maxPriorityFeePerGas: bigint;
  onStatus?: (message: string) => void;
}): Promise<Hash> {
  const wallet = getInjectedWalletClient();
  if (!wallet) throw new Error("Connect an injected wallet first");

  const usesProxy = await confirmWalletUsesProxy();
  if (!usesProxy.ok) {
    throw new Error(proxyRefusalMessage(usesProxy.reason));
  }

  const nonceBefore = await mixnetPublicClient.getTransactionCount({ address: opts.account });
  const started = performance.now();
  let walletHash: Hash | null = null;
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
    walletHash = hash;
    recordFlow({
      method: "eth_sendTransaction",
      host: "127.0.0.1:8545",
      transport: "NYM MIXNET",
      latencyMs: Math.round(performance.now() - started),
      detail: "wallet broadcast through the local NullTrace proxy",
    });
    return hash;
  } catch (sendErr) {
    if (isUnauthorized(sendErr)) throw sendErr;
    if (isUserRejected(sendErr)) {
      throw new Error("Wallet rejected the transaction.");
    }
    if (isRecoverableBroadcastError(sendErr)) {
      opts.onStatus?.("Waiting for the network to pick up your transaction");
      const receipt = walletHash ? await waitForReceipt(walletHash) : false;
      if (receipt && walletHash) return walletHash;
      const nonceAfter = await mixnetPublicClient.getTransactionCount({ address: opts.account });
      const retrySafe = canRetryBroadcast({
        receiptFound: false,
        nonceBefore: BigInt(nonceBefore),
        nonceAfter: BigInt(nonceAfter),
      });
      throw new BroadcastRetryError(
        retrySafe
          ? "The network has not picked up the transaction yet. You can retry."
          : "The network has not confirmed the transaction yet. Check the invoice list before sending again.",
        retrySafe,
        walletHash,
      );
    }
    if (isMixnetSlow(sendErr)) {
      throw new Error("The mixnet is slow or reconnecting. Retry in a few seconds.");
    }
    throw new Error(walletErrorMessage(sendErr));
  }
}

async function waitForReceipt(hash: Hash): Promise<boolean> {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    try {
      const receipt = await mixnetPublicClient.getTransactionReceipt({ hash });
      if (receipt) return true;
    } catch {
      // A missing receipt is normal while the pool is catching up.
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  return false;
}

export async function sendMixnetContractTx(
  opts: {
    account: Address;
    to: Address;
    data: `0x${string}`;
    value?: bigint;
  },
  onStatus?: (message: string) => void,
): Promise<Hash> {
  try {
    return await sendAuthorizedContractTx(opts, onStatus);
  } catch (err) {
    if (isMixnetSlow(err)) {
      throw new Error("The mixnet is slow or reconnecting. Retry in a few seconds.");
    }
    if (!isUnauthorized(err)) throw err;
    try {
      await requestWalletPermission();
    } catch (authErr) {
      throw new Error(walletErrorMessage(authErr));
    }
    try {
      return await sendAuthorizedContractTx(opts, onStatus);
    } catch (retryErr) {
      if (isUnauthorized(retryErr)) {
        throw new Error("MetaMask has not authorized this site. Reconnect the wallet and retry.");
      }
      throw retryErr;
    }
  }
}

export async function requestWalletPermission(): Promise<void> {
  if (!window.ethereum) throw new Error("No injected EVM wallet found");
  await window.ethereum.request({
    method: "wallet_requestPermissions",
    params: [{ eth_accounts: {} }],
  });
  await window.ethereum.request({ method: "eth_accounts" });
  await window.ethereum.request({ method: "eth_chainId" });
}

export class BroadcastRetryError extends Error {
  retrySafe: boolean;
  hash: Hash | null;

  constructor(message: string, retrySafe: boolean, hash: Hash | null) {
    super(message);
    this.name = "BroadcastRetryError";
    this.retrySafe = retrySafe;
    this.hash = hash;
  }
}

async function sendAuthorizedContractTx(
  opts: {
    account: Address;
    to: Address;
    data: `0x${string}`;
    value?: bigint;
  },
  onStatus?: (message: string) => void,
): Promise<Hash> {
  await ensureBscTestnet();
  const health = await probeLocalProxyWait();
  if (!health.reachable) throw new Error(proxyRefusalMessage("unreachable"));
  if (health.reconnecting || tunnelNeedsReconnect(health.tunnelState)) {
    throw new Error(proxyRefusalMessage("tunnel-down"));
  }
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
    const hash = hashSignedTransaction(signed as Hex);
    const started = performance.now();
    try {
      await mixnetPublicClient.sendRawTransaction({ serializedTransaction: signed });
    } catch (broadcastErr) {
      if (!isRecoverableBroadcastError(broadcastErr)) throw broadcastErr;
      onStatus?.("Waiting for the network to pick up your transaction");
      const receipt = await waitForReceipt(hash);
      if (receipt) return hash;
      const nonceAfter = await mixnetPublicClient.getTransactionCount({ address: opts.account });
      const retrySafe = canRetryBroadcast({ receiptFound: false, nonceBefore: BigInt(nonce), nonceAfter: BigInt(nonceAfter) });
      throw new BroadcastRetryError(
        retrySafe
          ? "The network has not picked up the transaction yet. You can retry."
          : "The network has not confirmed the transaction yet. Check the invoice list before sending again.",
        retrySafe,
        hash,
      );
    }
    recordFlow({
      method: "eth_sendRawTransaction",
      host: "bsc-testnet-rpc.publicnode.com",
      transport: "NYM MIXNET",
      latencyMs: Math.round(performance.now() - started),
      detail: "offline wallet signature, mixnet broadcast",
    });
    return hash;
  } catch (err) {
    if (err instanceof BroadcastRetryError) throw err;
    if (isUnauthorized(err)) throw err;
    if (isUserRejected(err)) {
      throw new Error("Wallet rejected the signature request.");
    }
    if (isMixnetSlow(err)) {
      throw new Error("The mixnet is slow or reconnecting. Retry in a few seconds.");
    }
    return sendViaWalletRpc({
      account: opts.account,
      to: opts.to,
      data: opts.data,
      value: opts.value,
      gas,
      maxFeePerGas: fees.maxFeePerGas,
      maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
      onStatus,
    });
  }
}

function isMixnetSlow(err: unknown): boolean {
  const message = walletErrorMessage(err);
  return /timed out|timeout|took too long|mixnet|fetch failed/i.test(message);
}

declare global {
  interface Window {
    ethereum?: {
      request: (args: { method: string; params?: unknown }) => Promise<unknown>;
      on?: (event: string, handler: (...args: unknown[]) => void) => void;
      removeListener?: (event: string, handler: (...args: unknown[]) => void) => void;
    };
  }
}
