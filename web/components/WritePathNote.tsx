"use client";

import type { WritePath } from "@/lib/proxy-rpc";

export function WritePathNote({
  path,
  busy,
  error,
  onEnableProxy,
}: {
  path: WritePath;
  busy: boolean;
  error: string | null;
  onEnableProxy: () => void;
}) {
  return (
    <div className="mt-4 rounded-lg border border-line bg-obsidian/50 px-3 py-2 text-sm text-mist">
      <div>{path.label}</div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button className="btn-ghost" disabled={busy || !path.proxyReachable} onClick={onEnableProxy}>
          {busy ? "Requesting…" : "Add NullTrace proxy network"}
        </button>
      </div>
      {error ? <div className="mt-2 text-leak">{error}</div> : null}
    </div>
  );
}
