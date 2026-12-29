"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { TunnelPill } from "./TunnelPill";

const NAV = [
  { href: "/", label: "Console" },
  { href: "/vault", label: "Vault" },
  { href: "/report", label: "Routing Report" },
  { href: "/proxy", label: "Local Proxy" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen grid-fade">
      <header className="sticky top-0 z-30 border-b border-line/80 bg-obsidian/85 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-mix/40 bg-mix/10 font-mono text-mix">
              NT
            </div>
            <div>
              <div className="text-sm font-semibold tracking-wide">NullTrace</div>
              <div className="font-mono text-[11px] text-mist">BNB Privacy · Nym Mixnet RPC Guard</div>
            </div>
          </div>
          <nav className="flex flex-wrap gap-1">
            {NAV.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-md px-3 py-1.5 text-sm ${
                    active ? "bg-mix/15 text-mix" : "text-mist hover:bg-white/5 hover:text-frost"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <TunnelPill />
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:py-8">{children}</main>
      <footer className="mx-auto max-w-7xl px-4 pb-8 font-mono text-[11px] text-mist">
        Testnet only · chainId 97 · Victor Ogundele · Nym Network Privacy Track
      </footer>
    </div>
  );
}
