"use client";

import { useCallback, useEffect, useState } from "react";
import { addProxyNetwork, describeWritePath, detectWalletUsesProxy, probeLocalProxy, type WritePath } from "@/lib/proxy-rpc";

export function useWritePath(walletConnected: boolean) {
  const [path, setPath] = useState<WritePath>(
    describeWritePath({ proxyReachable: false, walletUsesProxy: null, offlineSignLikely: false }),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const health = await probeLocalProxy();
    const walletUsesProxy = walletConnected ? await detectWalletUsesProxy() : null;
    setPath(
      describeWritePath({
        proxyReachable: health.reachable,
        walletUsesProxy,
        offlineSignLikely: false,
      }),
    );
  }, [walletConnected]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      void refresh();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const enableProxyNetwork = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      await addProxyNetwork();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }, [refresh]);

  return { path, busy, error, refresh, enableProxyNetwork };
}
