"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { encodeFunctionData, formatUnits, parseUnits, zeroAddress, type Address, type Hash } from "viem";
import { useAccount, useConnect, useDisconnect } from "wagmi";
import { injected } from "wagmi";
import { AddressLine } from "@/components/AddressLine";
import { WritePathNote } from "@/components/WritePathNote";
import { useWritePath } from "@/hooks/useWritePath";
import { STATUS_LABEL, mockUsdtAbi, vaultAbi } from "@/lib/abis";
import { DEPLOYMENT, isDeployed } from "@/lib/deployment";
import { walletErrorMessage } from "@/lib/wallet-error";
import {
  BroadcastRetryError,
  hasInjectedWallet,
  mixnetPublicClient,
  requestWalletPermission,
  sendMixnetContractTx,
} from "@/lib/wallet-write";

type InvoiceView = {
  id: bigint;
  merchant: Address;
  payer: Address;
  token: Address;
  amount: bigint;
  memoHash: string;
  status: number;
};

function countLabel(value: bigint, singular: string) {
  return `${value.toString()} ${value === 1n ? singular : `${singular}s`}`;
}

export default function VaultPage() {
  const { address, isConnected, chainId } = useAccount();
  const { connect, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const writePath = useWritePath(isConnected);

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [walletMissing, setWalletMissing] = useState(false);
  const [balance, setBalance] = useState<string>("n/a");
  const [stats, setStats] = useState<string>("Loading vault stats over the mixnet…");
  const [invoices, setInvoices] = useState<InvoiceView[]>([]);
  const [readsLoading, setReadsLoading] = useState(true);
  const [txHashes, setTxHashes] = useState<Hash[]>([]);
  const [payer, setPayer] = useState("");
  const [amount, setAmount] = useState("25");
  const [memo, setMemo] = useState("ISP bandwidth invoice");
  const [native, setNative] = useState(false);
  const [needsReconnect, setNeedsReconnect] = useState(false);
  const [retryAction, setRetryAction] = useState<null | (() => Promise<void>)>(null);
  const activeRun = useRef(0);

  const deployed = isDeployed();

  const refresh = useCallback(async () => {
    if (!deployed) {
      setReadsLoading(false);
      return;
    }
    setReadsLoading(true);
    try {
      const vaultStats = await mixnetPublicClient.readContract({
        address: DEPLOYMENT.nullTraceVault,
        abi: vaultAbi,
        functionName: "vaultStats",
      });
      setStats(
        `${countLabel(vaultStats.invoiceCount, "invoice")} · ${countLabel(vaultStats.openCount, "open invoice")} · ${countLabel(vaultStats.paidCount, "paid invoice")} · ${countLabel(vaultStats.releasedCount, "released invoice")}`,
      );

      if (address) {
        const bal = await mixnetPublicClient.readContract({
          address: DEPLOYMENT.mockUsdt,
          abi: mockUsdtAbi,
          functionName: "balanceOf",
          args: [address],
        });
        setBalance(`${formatUnits(bal, 6)} tUSDT`);

        const ids = await mixnetPublicClient.readContract({
          address: DEPLOYMENT.nullTraceVault,
          abi: vaultAbi,
          functionName: "getUserInvoices",
          args: [address],
        });
        const loaded: InvoiceView[] = [];
        for (const id of ids) {
          const inv = await mixnetPublicClient.readContract({
            address: DEPLOYMENT.nullTraceVault,
            abi: vaultAbi,
            functionName: "getInvoice",
            args: [id],
          });
          loaded.push({
            id: inv.id,
            merchant: inv.merchant,
            payer: inv.payer,
            token: inv.token,
            amount: inv.amount,
            memoHash: inv.memoHash,
            status: inv.status,
          });
        }
        setInvoices(loaded.reverse());
      } else {
        setBalance("n/a");
        const count = await mixnetPublicClient.readContract({
          address: DEPLOYMENT.nullTraceVault,
          abi: vaultAbi,
          functionName: "invoiceCount",
        });
        const loaded: InvoiceView[] = [];
        const start = count > 8n ? count - 7n : 1n;
        for (let id = start; id <= count; id++) {
          const inv = await mixnetPublicClient.readContract({
            address: DEPLOYMENT.nullTraceVault,
            abi: vaultAbi,
            functionName: "getInvoice",
            args: [id],
          });
          loaded.push({
            id: inv.id,
            merchant: inv.merchant,
            payer: inv.payer,
            token: inv.token,
            amount: inv.amount,
            memoHash: inv.memoHash,
            status: inv.status,
          });
        }
        setInvoices(loaded.reverse());
      }
    } catch (err) {
      setError(walletErrorMessage(err));
    } finally {
      setReadsLoading(false);
    }
  }, [address, deployed]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const ethereum = window.ethereum;
    if (!ethereum?.on || !ethereum.removeListener) return;
    const reread = () => {
      void ethereum.request({ method: "eth_accounts" });
      void ethereum.request({ method: "eth_chainId" });
      void refresh();
    };
    ethereum.on("chainChanged", reread);
    ethereum.on("accountsChanged", reread);
    return () => {
      ethereum.removeListener?.("chainChanged", reread);
      ethereum.removeListener?.("accountsChanged", reread);
    };
  }, [refresh]);

  const short = useMemo(() => (address ? `${address.slice(0, 6)}…${address.slice(-4)}` : "read-only demo"), [address]);

  function connectWallet() {
    setError(null);
    if (!hasInjectedWallet()) {
      setWalletMissing(true);
      return;
    }
    setWalletMissing(false);
    connect({ connector: injected() });
  }

  async function run(label: string, fn: () => Promise<void>) {
    const runId = Date.now();
    activeRun.current = runId;
    setBusy(label);
    setError(null);
    setTxHashes([]);
    setNeedsReconnect(false);
    setRetryAction(null);
    let promptSeen = false;
    const ethereum = window.ethereum;
    const originalRequest = ethereum?.request.bind(ethereum);
    if (ethereum && originalRequest) {
      ethereum.request = async (args) => {
        if (/^(eth_sendTransaction|eth_signTransaction|eth_sign|personal_sign|wallet_)/.test(args.method)) {
          promptSeen = true;
        }
        return originalRequest(args);
      };
    }
    const promptTimer = window.setTimeout(() => {
      if (activeRun.current !== runId || promptSeen) return;
      setBusy(null);
      setError("The wallet prompt has not appeared. Retry.");
      setRetryAction(() => () => run(label, fn));
    }, 15_000);
    try {
      await fn();
      if (activeRun.current !== runId) return;
      await refresh();
    } catch (err) {
      if (activeRun.current !== runId) return;
      if (err instanceof BroadcastRetryError) {
        setError(err.message);
        if (err.retrySafe) setRetryAction(() => () => run(label, fn));
      } else {
        const message = walletErrorMessage(err);
        setError(message);
        if (/not authorized|Reconnect the wallet/i.test(message)) setNeedsReconnect(true);
      }
    } finally {
      window.clearTimeout(promptTimer);
      if (ethereum && originalRequest) ethereum.request = originalRequest;
      if (activeRun.current === runId) setBusy(null);
    }
  }

  async function reconnectWallet() {
    setError(null);
    try {
      await requestWalletPermission();
      setNeedsReconnect(false);
    } catch (err) {
      setError(walletErrorMessage(err));
      setNeedsReconnect(true);
    }
  }

  async function writeTx(opts: { account: Address; to: Address; data: `0x${string}`; value?: bigint }) {
    const hash = await sendMixnetContractTx(opts, (message) => setBusy(message));
    setTxHashes((current) => [...current, hash]);
    return hash;
  }

  return (
    <div className="space-y-6">
      <section className="panel p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold">Private Invoice Vault</h1>
            <p className="mt-2 max-w-2xl text-sm text-mist">
              Every RPC read goes through the custom Nym mix-fetch viem transport. Testnet only.{" "}
              {isConnected ? `Wallet ${short} on chain ${chainId ?? "?"}.` : "No wallet connected. Showing the read-only demo view."}
            </p>
          </div>
          <div className="flex gap-2">
            {isConnected ? (
              <button className="btn-ghost" onClick={() => disconnect()}>
                Disconnect
              </button>
            ) : (
              <button className="btn-mix" disabled={isPending} onClick={connectWallet}>
                Connect MetaMask
              </button>
            )}
          </div>
        </div>
        <WritePathNote
          path={writePath.path}
          busy={writePath.busy}
          error={writePath.error}
          proxyTimedOut={writePath.proxyTimedOut}
          tunnelReconnecting={writePath.tunnelReconnecting}
          needsSwitch={Boolean(isConnected && chainId && chainId !== 97)}
          showRpcStep={writePath.showRpcStep && chainId === 97}
          waitingForPermission={writePath.waitingForPermission}
          onEnableProxy={() => void writePath.enableProxyNetwork()}
          onSwitchChain={() => void writePath.switchChain()}
        />
        {walletMissing ? (
          <div className="mt-4 rounded-lg border border-amber/40 bg-amber/10 px-3 py-2 text-sm text-amber">
            No injected wallet found. Install MetaMask from{" "}
            <a className="underline" href="https://metamask.io/download/" target="_blank" rel="noreferrer">
              https://metamask.io/download/
            </a>{" "}
            and reload this page.
          </div>
        ) : null}
        {!deployed ? (
          <div className="mt-4 rounded-lg border border-amber/40 bg-amber/10 px-3 py-2 text-sm text-amber">
            Contracts are not deployed yet. Run <span className="font-mono">contracts/scripts/deploy-bsc-testnet.sh</span>{" "}
            to write addresses into <span className="font-mono">web/config/deployment.json</span>. Mixnet RPC reads still work.
          </div>
        ) : null}
        {chainId && chainId !== 97 ? (
          <div className="mt-4 rounded-lg border border-leak/40 bg-leak/10 px-3 py-2 text-sm text-leak">
            Wallet chainId is {chainId}. NullTrace aborts mainnet and any non-testnet network.
          </div>
        ) : null}
        {error ? <div className="mt-4 rounded-lg border border-leak/40 bg-leak/10 px-3 py-2 text-sm text-leak">{error}</div> : null}
        {needsReconnect ? (
          <button className="btn-mix mt-3" onClick={() => void reconnectWallet()}>
            Reconnect wallet
          </button>
        ) : null}
        {retryAction ? (
          <button className="btn-ghost mt-3" onClick={() => void retryAction()}>
            Retry
          </button>
        ) : null}
        {busy ? <div className="mt-4 font-mono text-xs text-cyan">{busy}…</div> : null}
        {txHashes.length > 0 ? (
          <div className="mt-4 space-y-1 text-sm">
            {txHashes.map((hash) => (
              <div key={hash}>
                Transaction{" "}
                <a
                  className="font-mono text-cyan underline"
                  href={`https://testnet.bscscan.com/tx/${hash}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {hash}
                </a>
              </div>
            ))}
          </div>
        ) : null}
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <div className="panel p-4">
          <div className="font-mono text-[11px] uppercase text-mist">tUSDT balance</div>
          <div className="mt-2 text-xl">{balance}</div>
          {!isConnected ? <p className="mt-2 text-xs text-mist">A connected wallet is needed for writes.</p> : null}
          <button
            className="btn-mix mt-4"
            disabled={!isConnected || !deployed || !!busy}
            onClick={() =>
              void run("Faucet drip", async () => {
                if (!address) return;
                const data = encodeFunctionData({ abi: mockUsdtAbi, functionName: "faucet" });
                await writeTx({ account: address, to: DEPLOYMENT.mockUsdt, data });
              })
            }
          >
            One-click 500 tUSDT faucet
          </button>
        </div>
        <div className="panel space-y-3 p-4 lg:col-span-2">
          <div className="font-mono text-[11px] uppercase text-mist">Vault stats</div>
          <div className="mt-2 text-sm">{stats}</div>
          <AddressLine label="tUSDT" address={DEPLOYMENT.mockUsdt} />
          <AddressLine label="Vault" address={DEPLOYMENT.nullTraceVault} />
        </div>
      </section>

      <section className="panel p-5">
        <h2 className="text-sm font-semibold">Create invoice</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-xs text-mist">
            Payer address
            <input className="input mt-1" value={payer} onChange={(e) => setPayer(e.target.value)} placeholder="0x…" />
          </label>
          <label className="text-xs text-mist">
            Amount {native ? "tBNB" : "tUSDT"}
            <input className="input mt-1" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <label className="text-xs text-mist sm:col-span-2">
            Memo
            <input className="input mt-1" value={memo} onChange={(e) => setMemo(e.target.value)} />
          </label>
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm text-mist">
          <input type="checkbox" checked={native} onChange={(e) => setNative(e.target.checked)} />
          Native tBNB invoice
        </label>
        <button
          className="btn-mix mt-4"
          disabled={!isConnected || !deployed || !!busy}
          onClick={() =>
            void run("Create invoice", async () => {
              if (!address) return;
              const token = native ? zeroAddress : DEPLOYMENT.mockUsdt;
              const value = native ? parseUnits(amount, 18) : parseUnits(amount, 6);
              const data = encodeFunctionData({
                abi: vaultAbi,
                functionName: "createInvoice",
                args: [payer as Address, token, value, memo],
              });
              await writeTx({ account: address, to: DEPLOYMENT.nullTraceVault, data });
            })
          }
        >
          Create invoice
        </button>
      </section>

      <section className="panel overflow-hidden">
        <div className="border-b border-line px-4 py-3 text-sm font-semibold">Invoices</div>
        <div className="divide-y divide-line">
          {readsLoading ? (
            <div className="px-4 py-6 text-sm text-mist">Loading invoices over the mixnet. The first read can take several seconds.</div>
          ) : invoices.length === 0 ? (
            <div className="px-4 py-6 text-sm text-mist">No invoices found.</div>
          ) : (
            invoices.map((inv) => (
              <div key={inv.id.toString()} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="font-mono text-sm">
                    #{inv.id.toString()} · {STATUS_LABEL[inv.status] ?? inv.status}
                  </div>
                  <div className="mt-1 text-sm text-mist">{inv.memoHash}</div>
                  <div className="mt-1 font-mono text-[11px] text-mist">
                    {inv.token === zeroAddress ? `${formatUnits(inv.amount, 18)} tBNB` : `${formatUnits(inv.amount, 6)} tUSDT`} · payer{" "}
                    {inv.payer.slice(0, 8)}…
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    className="btn-ghost"
                    disabled={!isConnected || !!busy || inv.status !== 1}
                    onClick={() =>
                      void run("Pay invoice", async () => {
                        if (!address) return;
                        if (inv.token !== zeroAddress) {
                          const allowance = await mixnetPublicClient.readContract({
                            address: DEPLOYMENT.mockUsdt,
                            abi: mockUsdtAbi,
                            functionName: "allowance",
                            args: [address, DEPLOYMENT.nullTraceVault],
                          });
                          if (allowance < inv.amount) {
                            setBusy(`Step 1 of 2: allow the vault to take ${formatUnits(inv.amount, 6)} tUSDT`);
                            const approve = encodeFunctionData({
                              abi: mockUsdtAbi,
                              functionName: "approve",
                              args: [DEPLOYMENT.nullTraceVault, inv.amount],
                            });
                            await writeTx({ account: address, to: DEPLOYMENT.mockUsdt, data: approve });
                            setBusy("Step 2 of 2: pay");
                          }
                        }
                        const data = encodeFunctionData({
                          abi: vaultAbi,
                          functionName: "payInvoice",
                          args: [inv.id],
                        });
                        await writeTx({
                          account: address,
                          to: DEPLOYMENT.nullTraceVault,
                          data,
                          value: inv.token === zeroAddress ? inv.amount : 0n,
                        });
                      })
                    }
                  >
                    Pay
                  </button>
                  <button
                    className="btn-ghost"
                    disabled={!isConnected || !!busy || inv.status !== 2}
                    onClick={() =>
                      void run("Release invoice", async () => {
                        if (!address) return;
                        const data = encodeFunctionData({
                          abi: vaultAbi,
                          functionName: "releaseInvoice",
                          args: [inv.id],
                        });
                        await writeTx({ account: address, to: DEPLOYMENT.nullTraceVault, data });
                      })
                    }
                  >
                    Release
                  </button>
                  <button
                    className="btn-ghost"
                    disabled={!isConnected || !!busy || (inv.status !== 1 && inv.status !== 2)}
                    onClick={() =>
                      void run("Cancel invoice", async () => {
                        if (!address) return;
                        const data = encodeFunctionData({
                          abi: vaultAbi,
                          functionName: "cancelInvoice",
                          args: [inv.id],
                        });
                        await writeTx({ account: address, to: DEPLOYMENT.nullTraceVault, data });
                      })
                    }
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
