"use client";

import { useState } from "react";
import { PRIMARY_RPC } from "@/lib/constants";
import { probeCspDirectRpc } from "@/lib/csp-probe";
import { BlockedLeakError } from "@/lib/leak-guard";

export function LeakDemo() {
  const [status, setStatus] = useState<string>("Idle. Click to attempt a rogue direct RPC fetch.");
  const [blocked, setBlocked] = useState(false);

  async function simulate() {
    setBlocked(false);
    setStatus("Attempting direct fetch to BSC Testnet RPC…");
    try {
      await fetch(PRIMARY_RPC, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
      });
      setStatus("UNEXPECTED: the leak was not blocked. Fail-closed guard did not fire.");
    } catch (err) {
      const blockedLeak = err instanceof BlockedLeakError || (err instanceof Error && /BLOCKED LEAK|Failed to fetch|CSP/i.test(err.message));
      setBlocked(true);
      const csp = await probeCspDirectRpc();
      const cspNote = csp.violations[0]
        ? ` CSP ${csp.violations[0].violatedDirective} blocked ${csp.violations[0].blockedUri}.`
        : "";
      setStatus(
        blockedLeak
          ? `BLOCKED LEAK: the guard intercepted the direct BSC RPC call before any byte left.${cspNote}`
          : `Blocked: ${err instanceof Error ? err.message : String(err)}${cspNote}`,
      );
    }
  }

  return (
    <section className="panel p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold">Fail-Closed Kill Switch</h2>
          <p className="mt-1 max-w-2xl text-sm text-mist">
            Simulate a rogue clearnet leak to <span className="font-mono text-cyan">{PRIMARY_RPC}</span>. The JS guard
            blocks this host, and CSP <span className="font-mono">connect-src</span> omits it, so the request dies locally.
          </p>
        </div>
        <button className="btn-leak" onClick={() => void simulate()}>
          Simulate Clearnet Leak
        </button>
      </div>
      <div className={`mt-4 rounded-lg border px-3 py-2 font-mono text-xs ${blocked ? "border-leak/40 bg-leak/10 text-leak" : "border-line text-mist"}`}>
        {status}
      </div>
    </section>
  );
}
