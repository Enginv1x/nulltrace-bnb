"use client";

import { useEffect, useState } from "react";
import { useExitAttribution } from "@/hooks/useExitAttribution";
import { getKnownExitIp, setKnownExitIp } from "@/lib/flow-log";
import { mixnetIpLookup } from "@/lib/mix-rpc";
import { ensureTunnel, getTunnelState, type TunnelState } from "@/lib/tunnel";

export function TunnelPill() {
  const [state, setState] = useState<TunnelState>({ state: "connecting" });
  const [exitIp, setExitIp] = useState<string | null>(getKnownExitIp());
  const { attribution } = useExitAttribution(exitIp, null);

  useEffect(() => {
    let cancelled = false;

    async function boot() {
      try {
        await ensureTunnel();
        const tunnel = await getTunnelState();
        if (!cancelled) setState(tunnel);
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
      } catch {
        const tunnel = await getTunnelState();
        if (!cancelled) setState(tunnel.state === "ready" ? tunnel : { state: "failed", reason: { kind: "task_exited" } });
      }
    }

    void boot();
    const timer = window.setInterval(() => {
      void getTunnelState().then((tunnel) => {
        if (!cancelled) setState(tunnel);
      });
      const known = getKnownExitIp();
      if (!cancelled && known) setExitIp(known);
    }, 4000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const ready = state.state === "ready";
  const failed = state.state === "failed";

  return (
    <div
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 font-mono text-[11px] ${
        ready
          ? "border-mix/40 bg-mix/10 text-mix"
          : failed
            ? "border-leak/40 bg-leak/10 text-leak"
            : "border-amber/40 bg-amber/10 text-amber"
      }`}
    >
      <span className={`h-2 w-2 rounded-full ${ready ? "bg-mix" : failed ? "bg-leak" : "animate-pulse bg-amber"}`} />
      {ready ? "Protected via Nym IPR" : failed ? "Tunnel failed" : "Connecting"}
      {exitIp ? <span className="text-frost/80">exit {exitIp}</span> : null}
      {attribution?.nym?.country ? <span className="text-frost/80">{attribution.nym.country}</span> : null}
      {attribution?.nym?.exitIpr ? <span className="text-frost/80">IPR</span> : null}
    </div>
  );
}
