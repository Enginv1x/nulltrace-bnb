import type { MixFetchLike, TunnelState } from "./types.js";

let tunnelPromise: Promise<void> | undefined;
let mixFetchFn: MixFetchLike | undefined;
let getTunnelStateFn: (() => Promise<TunnelState>) | undefined;
let disconnectFn: (() => Promise<void>) | undefined;

/** setupMixTunnel is one-shot per process. Concurrent callers share this promise. */
export async function ensureMixTunnel(): Promise<void> {
  tunnelPromise ??= import("@nymproject/mix-fetch")
    .then(async (mod) => {
      await mod.setupMixTunnel({ connectTimeoutMs: 60_000 });
      mixFetchFn = mod.mixFetch as MixFetchLike;
      getTunnelStateFn = mod.getTunnelState as () => Promise<TunnelState>;
      disconnectFn = mod.disconnectMixTunnel;
    })
    .catch((err) => {
      tunnelPromise = undefined;
      mixFetchFn = undefined;
      getTunnelStateFn = undefined;
      disconnectFn = undefined;
      throw err;
    });
  return tunnelPromise;
}

export async function mixFetch(input: string, init?: RequestInit): Promise<Response> {
  await ensureMixTunnel();
  if (!mixFetchFn) {
    throw new Error("mixnet tunnel is not ready");
  }
  return mixFetchFn(input, init);
}

export async function readTunnelState(): Promise<TunnelState> {
  if (!getTunnelStateFn) {
    try {
      const mod = await import("@nymproject/mix-fetch");
      getTunnelStateFn = mod.getTunnelState as () => Promise<TunnelState>;
    } catch {
      return { state: "connecting" };
    }
  }
  return getTunnelStateFn();
}

export async function shutdownTunnel(): Promise<void> {
  if (disconnectFn) {
    await disconnectFn();
  }
}
