"use client";

import type { ExitAttribution } from "@/lib/exit-attribution";

export function ExitAttributionNote({ attribution }: { attribution: ExitAttribution | null }) {
  if (!attribution) return null;
  const nym = attribution.nym;
  return (
    <div className="mt-3 space-y-1 font-mono text-[11px] text-mist">
      {attribution.direct ? (
        <div>
          Direct {attribution.direct.ip}
          {attribution.direct.org ? ` · ${attribution.direct.org}` : ""}
          {attribution.direct.asn ? ` · ${attribution.direct.asn}` : ""}
        </div>
      ) : null}
      {attribution.exit ? (
        <div>
          Exit {attribution.exit.ip}
          {attribution.exit.org ? ` · ${attribution.exit.org}` : ""}
          {attribution.exit.asn ? ` · ${attribution.exit.asn}` : ""}
        </div>
      ) : null}
      {nym ? (
        <div>
          Nym {nym.identityKey || "unknown identity"}
          {nym.country ? ` · ${nym.country}` : ""}
          {nym.exitIpr ? " · exit IPR" : " · not an exit IPR"}
        </div>
      ) : attribution.exit ? (
        <div>Nym directory has no described node for this exit IP.</div>
      ) : null}
    </div>
  );
}
