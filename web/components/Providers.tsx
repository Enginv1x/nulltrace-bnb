"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { WagmiProvider } from "wagmi";
import { probeCspDirectRpc } from "@/lib/csp-probe";
import { getCspViolations, installLeakGuard } from "@/lib/leak-guard";
import { wagmiConfig } from "@/lib/wagmi";
import { ensureTunnel } from "@/lib/tunnel";

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());

  useEffect(() => {
    installLeakGuard();
    window.__nulltraceAudit = { probeCspDirectRpc, getCspViolations };
    void ensureTunnel().catch((err) => {
      console.error("Nym tunnel bootstrap failed", err);
    });
  }, []);

  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </WagmiProvider>
  );
}
