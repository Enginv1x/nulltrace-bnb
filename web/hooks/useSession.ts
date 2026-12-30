"use client";

import { useEffect, useState } from "react";
import { useExitAttribution } from "@/hooks/useExitAttribution";
import { IP_ECHO_URL } from "@/lib/constants";
import { getKnownExitIp, setKnownExitIp } from "@/lib/flow-log";
import { mixnetIpLookup } from "@/lib/mix-rpc";
import { ensureTunnel, getTunnelState, type TunnelState } from "@/lib/tunnel";

export type SessionState = {
  tunnel: TunnelState;
  directIp: string | null;
  exitIp: string | null;
  readyAt: number | null;
  uptimeSec: number;
  error: string | null;
};

export function useSession() {
  const [tunnel, setTunnel] = useState<TunnelState>({ state: "connecting" });
  const [directIp, setDirectIp] = useState<string | null>(null);
  const [exitIp, setExitIp] = useState<string | null>(getKnownExitIp());
  const [readyAt, setReadyAt] = useState<number | null>(null);
  const [uptimeSec, setUptimeSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const { attribution, error: attributionError } = useExitAttribution(exitIp, directIp);

  useEffect(() => {
    let cancelled = false;

    async function boot() {
      try {
        const direct = await fetch(IP_ECHO_URL);
        const directJson = (await direct.json()) as { ip: string };
        if (!cancelled) setDirectIp(directJson.ip);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "direct IP lookup failed");
      }

      try {
        await ensureTunnel();
        const state = await getTunnelState();
        if (!cancelled) {
          setTunnel(state);
          if (state.state === "ready") setReadyAt((current) => current ?? Date.now());
        }
        for (let attempt = 0; attempt < 3; attempt += 1) {
          try {
            const ip = await mixnetIpLookup();
            if (!cancelled) {
              setKnownExitIp(ip);
              setExitIp(ip);
            }
            break;
          } catch {
            await new Promise((resolve) => window.setTimeout(resolve, 1500));
          }
        }
      } catch (err) {
        const state = await getTunnelState();
        if (!cancelled) {
          setTunnel(state.state === "ready" ? state : { state: "failed", reason: { kind: "task_exited" } });
          setError(err instanceof Error ? err.message : "tunnel failed");
        }
      }
    }

    void boot();
    const timer = window.setInterval(() => {
      void getTunnelState().then((state) => {
        if (cancelled) return;
        setTunnel(state);
        if (state.state === "ready") setReadyAt((current) => current ?? Date.now());
      });
      const known = getKnownExitIp();
      if (!cancelled && known) setExitIp(known);
    }, 2000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!readyAt) return;
    const timer = window.setInterval(() => {
      setUptimeSec(Math.max(0, Math.floor((Date.now() - readyAt) / 1000)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [readyAt]);

  return {
    tunnel,
    directIp,
    exitIp,
    readyAt,
    uptimeSec,
    error: error ?? attributionError,
    attribution,
  };
}
