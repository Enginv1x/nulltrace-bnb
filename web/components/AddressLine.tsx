"use client";

import { useState } from "react";
import { getAddress, type Address } from "viem";

export function AddressLine({ label, address }: { label: string; address: Address | string }) {
  const checksum = getAddress(address);
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(checksum);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="font-mono text-[11px] uppercase text-mist">{label}</div>
        <div className="break-all font-mono text-xs text-frost">{checksum}</div>
      </div>
      <div className="flex shrink-0 gap-2">
        <a
          className="btn-ghost px-2 py-1 text-xs"
          href={`https://testnet.bscscan.com/address/${checksum}`}
          target="_blank"
          rel="noreferrer"
        >
          BscScan
        </a>
        <button className="btn-ghost px-2 py-1 text-xs" type="button" onClick={() => void copy()}>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}
