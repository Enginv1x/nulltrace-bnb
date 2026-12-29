import { recordFlow } from "./flow-log";

export type TunnelState =
  | { state: "connecting" }
  | { state: "ready" }
  | { state: "shutting_down" }
  | { state: "shutdown" }
  | { state: "failed"; reason: { kind: string; task?: string } };

type MixFetchModule = typeof import("@nymproject/mix-fetch");

let tunnelPromise: Promise<MixFetchModule> | undefined;
let bootstrapRecorded = false;

export function ensureTunnel(): Promise<MixFetchModule> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Nym mix tunnel is browser-only"));
  }

  // setupMixTunnel is one-shot per page. Concurrent callers share this promise.
  tunnelPromise ??= import("@nymproject/mix-fetch")
    .then(async (mod) => {
      const started = performance.now();
      if (!bootstrapRecorded) {
        bootstrapRecorded = true;
        recordFlow({
          method: "GET topology",
          host: "validator.nymtech.net",
          transport: "BOOTSTRAP EXCEPTION",
          exitIp: null,
          latencyMs: 0,
          detail: "Nym topology lookup before mixnet traffic exists",
        });
        recordFlow({
          method: "WebSocket",
          host: "nym-entry-gateway",
          transport: "BOOTSTRAP EXCEPTION",
          exitIp: null,
          latencyMs: 0,
          detail: "Nym entry gateway websocket; gateway sees the client IP",
        });
      }
      await mod.setupMixTunnel({ connectTimeoutMs: 60_000 });
      recordFlow({
        method: "setupMixTunnel",
        host: "nym-mixnet",
        transport: "NYM MIXNET",
        latencyMs: Math.round(performance.now() - started),
        detail: "tunnel ready",
      });
      return mod;
    })
    .catch((err) => {
      tunnelPromise = undefined;
      throw err;
    });

  return tunnelPromise;
}

export async function mixFetch(input: string, init?: RequestInit): Promise<Response> {
  const mod = await ensureTunnel();
  return mod.mixFetch(input, init);
}

export async function getTunnelState(): Promise<TunnelState> {
  if (typeof window === "undefined") return { state: "connecting" };
  try {
    const mod = await import("@nymproject/mix-fetch");
    return (await mod.getTunnelState()) as TunnelState;
  } catch {
    return { state: "connecting" };
  }
}
