"use client";

import { useEffect, useState } from "react";
import { IP_ECHO_URL } from "@/lib/constants";
import { fetchExitAttribution, type ExitAttribution } from "@/lib/exit-attribution";
import { getKnownExitIp, setKnownExitIp } from "@/lib/flow-log";
import { mixnetIpLookup } from "@/lib/mix-rpc";
import { ensureTunnel, getTunnelState, type TunnelState } from "@/lib/tunnel";

export type SessionSnapshot = {
  tunnel: TunnelState;
  directIp: string | null;
  exitIp: string | null;
  readyAt: number | null;
  uptimeSec: number;
  updatedAt: string | null;
  error: string | null;
  attribution: ExitAttribution | null;
};

const listeners = new Set<(snapshot: SessionSnapshot) => void>();

let snapshot: SessionSnapshot = {
  tunnel: { state: "connecting" },
  directIp: null,
  exitIp: getKnownExitIp(),
  readyAt: null,
  uptimeSec: 0,
  updatedAt: null,
  error: null,
  attribution: null,
};

let started = false;

function emit() {
  listeners.forEach((listener) => listener(snapshot));
}

function patch(partial: Partial<SessionSnapshot>) {
  snapshot = { ...snapshot, ...partial };
  emit();
}

async function refreshAttribution() {
  if (!snapshot.exitIp && !snapshot.directIp) return;
  try {
    const attribution = await fetchExitAttribution(snapshot.exitIp, snapshot.directIp);
    patch({ attribution, updatedAt: new Date().toISOString(), error: null });
  } catch (err) {
    patch({ error: err instanceof Error ? err.message : "exit attribution failed" });
  }
}

function startSession() {
  if (started || typeof window === "undefined") return;
  started = true;

  void (async () => {
    try {
      const direct = await fetch(IP_ECHO_URL);
      const directJson = (await direct.json()) as { ip: string };
      patch({ directIp: directJson.ip });
      await refreshAttribution();
    } catch (err) {
      patch({ error: err instanceof Error ? err.message : "direct IP lookup failed" });
    }

    try {
      await ensureTunnel();
      const tunnel = await getTunnelState();
      patch({
        tunnel,
        readyAt: tunnel.state === "ready" ? Date.now() : snapshot.readyAt,
      });
      for (let attempt = 0; attempt < 8; attempt += 1) {
        try {
          const ip = await mixnetIpLookup();
          setKnownExitIp(ip);
          patch({ exitIp: ip });
          await refreshAttribution();
          break;
        } catch {
          await new Promise((resolve) => window.setTimeout(resolve, 2000));
        }
      }
    } catch (err) {
      const tunnel = await getTunnelState();
      patch({
        tunnel: tunnel.state === "ready" ? tunnel : { state: "failed", reason: { kind: "task_exited" } },
        error: err instanceof Error ? err.message : "tunnel failed",
      });
    }
  })();

  window.setInterval(() => {
    void getTunnelState().then((tunnel) => {
      patch({
        tunnel,
        readyAt: tunnel.state === "ready" ? (snapshot.readyAt ?? Date.now()) : snapshot.readyAt,
        exitIp: getKnownExitIp() ?? snapshot.exitIp,
      });
    });
    if (snapshot.readyAt) {
      patch({ uptimeSec: Math.max(0, Math.floor((Date.now() - snapshot.readyAt) / 1000)) });
    }
  }, 1000);
}

export function useSession() {
  const [state, setState] = useState(snapshot);

  useEffect(() => {
    startSession();
    listeners.add(setState);
    setState(snapshot);
    return () => {
      listeners.delete(setState);
    };
  }, []);

  return state;
}
