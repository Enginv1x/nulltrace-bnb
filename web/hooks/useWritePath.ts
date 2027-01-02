"use client";

import { useCallback, useEffect, useState } from "react";
import {
  addProxyNetwork,
  confirmWalletUsesProxy,
  describeWritePath,
  probeLocalProxy,
  proxyRefusalMessage,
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
  const [tunnelReconnecting, setTunnelReconnecting] = useState(false);
  const [showRpcStep, setShowRpcStep] = useState(false);

  const refresh = useCallback(async () => {
    const health = await probeLocalProxy();
    setProxyTimedOut(health.timedOut);
    setTunnelReconnecting(health.reachable && health.reconnecting);
    setPath((current) =>
      describeWritePath({
        proxyReachable: health.reachable,
        walletUsesProxy: health.reachable ? current.walletUsesProxy : false,
        offlineSignLikely: false,
        tunnelReconnecting: health.reachable && health.reconnecting,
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
      const confirmed = walletConnected ? await confirmWalletUsesProxy() : null;
      const health = await probeLocalProxy();
      setProxyTimedOut(health.timedOut);
      setTunnelReconnecting(health.reachable && health.reconnecting);
      setPath(
        describeWritePath({
          proxyReachable: health.reachable,
          walletUsesProxy: confirmed ? confirmed.ok : null,
          offlineSignLikely: false,
          tunnelReconnecting: health.reachable && health.reconnecting,
        }),
      );
      if (confirmed && !confirmed.ok) setError(proxyRefusalMessage(confirmed.reason));
      if (confirmed?.ok) setShowRpcStep(false);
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
      setShowRpcStep(true);
    } catch (err) {
      setError(walletErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }, []);

  return { path, busy, error, proxyTimedOut, tunnelReconnecting, showRpcStep, refresh, enableProxyNetwork, switchChain };
}
