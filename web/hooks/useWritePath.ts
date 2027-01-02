"use client";

import { useCallback, useEffect, useState } from "react";
import {
  addProxyNetwork,
  confirmWalletUsesProxy,
  describeWritePath,
  probeLocalProxy,
  switchToBscTestnet,
  type WritePath,
} from "@/lib/proxy-rpc";
import { walletErrorMessage } from "@/lib/wallet-error";

export function useWritePath(walletConnected: boolean) {
  const [path, setPath] = useState<WritePath>(
    describeWritePath({ proxyReachable: false, walletUsesProxy: null, offlineSignLikely: false }),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proxyTimedOut, setProxyTimedOut] = useState(false);

  const refresh = useCallback(async () => {
    const health = await probeLocalProxy();
    setProxyTimedOut(health.timedOut);
    setPath((current) =>
      describeWritePath({
        proxyReachable: health.reachable,
        walletUsesProxy: health.reachable ? current.walletUsesProxy : false,
        offlineSignLikely: false,
      }),
    );
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      void refresh();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [refresh, walletConnected]);

  const enableProxyNetwork = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      await addProxyNetwork();
      const usesProxy = walletConnected ? await confirmWalletUsesProxy() : null;
      const health = await probeLocalProxy();
      setProxyTimedOut(health.timedOut);
      setPath(
        describeWritePath({
          proxyReachable: health.reachable,
          walletUsesProxy: usesProxy,
          offlineSignLikely: false,
        }),
      );
      if (walletConnected && !usesProxy) {
        setError("The proxy did not see the wallet marker. Set the BSC Testnet RPC to http://127.0.0.1:8545 and retry.");
      }
    } catch (err) {
      setError(walletErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }, [walletConnected]);

  const switchChain = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      await switchToBscTestnet();
    } catch (err) {
      setError(walletErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }, []);

  return { path, busy, error, proxyTimedOut, refresh, enableProxyNetwork, switchChain };
}
