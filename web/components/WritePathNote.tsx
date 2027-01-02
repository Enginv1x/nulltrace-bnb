"use client";

import { LOCAL_NETWORK_NOTE, PERMISSION_WAIT_NOTE, PROXY_RPC_NEXT_STEP, type WritePath } from "@/lib/proxy-rpc";

export function WritePathNote({
  path,
  busy,
  error,
  proxyTimedOut,
  tunnelReconnecting,
  needsSwitch,
  showRpcStep,
  waitingForPermission,
  onEnableProxy,
  onSwitchChain,
}: {
  path: WritePath;
  busy: boolean;
  error: string | null;
  proxyTimedOut: boolean;
  tunnelReconnecting: boolean;
  needsSwitch: boolean;
  showRpcStep: boolean;
  waitingForPermission: boolean;
  onEnableProxy: () => void;
  onSwitchChain: () => void;
}) {
  return (
    <div className="mt-4 rounded-lg border border-line bg-obsidian/50 px-3 py-2 text-sm text-mist">
      <div>{path.label}</div>
      {tunnelReconnecting ? <p className="mt-2">Reconnecting to the mixnet.</p> : null}
      {!path.proxyReachable ? <p className="mt-2">{LOCAL_NETWORK_NOTE}</p> : null}
      {waitingForPermission ? <p className="mt-2">{PERMISSION_WAIT_NOTE}</p> : null}
      {proxyTimedOut && !waitingForPermission ? (
        <p className="mt-2">The proxy health check timed out before 127.0.0.1 answered.</p>
      ) : null}
      {showRpcStep ? <p className="mt-2 text-frost">{PROXY_RPC_NEXT_STEP}</p> : null}
      <div className="mt-2 flex flex-wrap gap-2">
        {needsSwitch ? (
          <button className="btn-mix" disabled={busy} onClick={onSwitchChain}>
            Switch to BSC Testnet
          </button>
        ) : null}
        <button className="btn-ghost" disabled={busy || !path.proxyReachable} onClick={onEnableProxy}>
          {busy ? "Requesting…" : "Add NullTrace proxy network"}
        </button>
      </div>
      {error ? <div className="mt-2 text-leak">{error}</div> : null}
    </div>
  );
}
