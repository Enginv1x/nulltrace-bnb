"use client";

import { useEffect, useState } from "react";
import { useSession } from "@/hooks/useSession";

export function HeaderStatus() {
  const session = useSession();
  const [clock, setClock] = useState("");

  useEffect(() => {
    const tick = () => setClock(new Date().toISOString().slice(11, 19));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const ready = session.tunnel.state === "ready";
  const failed = session.tunnel.state === "failed";
  const label = failed ? "Tunnel failed" : ready ? "Protected via Nym" : "Connecting";
  const color = failed ? "bg-leak" : ready ? "bg-mix" : "bg-amber";

  return (
    <div className="flex items-center gap-3 font-mono text-[11px] text-mist">
      <span className="inline-flex items-center gap-2">
        <span className={`h-1.5 w-1.5 ${color}`} />
        {label}
      </span>
      <span>{clock ? `${clock} UTC` : ""}</span>
    </div>
  );
}
