"use client";

import { useEffect, useState } from "react";
import { fetchExitAttribution, type ExitAttribution } from "@/lib/exit-attribution";

export function useExitAttribution(exitIp: string | null, directIp: string | null) {
  const [attribution, setAttribution] = useState<ExitAttribution | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!exitIp && !directIp) {
      setAttribution(null);
      return;
    }
    let cancelled = false;
    void fetchExitAttribution(exitIp, directIp)
      .then((value) => {
        if (!cancelled) {
          setAttribution(value);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [exitIp, directIp]);

  return { attribution, error };
}
