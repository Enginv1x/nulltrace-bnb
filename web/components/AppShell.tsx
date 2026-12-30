"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { BrandMark } from "./BrandMark";
import { HeaderStatus } from "./HeaderStatus";

const NAV = [
  { href: "/console", label: "Console" },
  { href: "/vault", label: "Vault" },
  { href: "/report", label: "Report" },
  { href: "/proxy", label: "Proxy" },
];

function themeFor(pathname: string) {
  if (pathname === "/" || pathname.startsWith("/report")) return "light";
  return "dark";
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const theme = themeFor(pathname);
  const landing = pathname === "/";
  const dark = theme === "dark";

  return (
    <div data-theme={theme} className="min-h-screen bg-obsidian text-frost">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <Link href="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <BrandMark />
            NullTrace
          </Link>
          <nav className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-mist">
            {NAV.map((item) => {
              const active = pathname === item.href;
              return (
                <Link key={item.href} href={item.href} className={active ? "text-frost" : "hover:text-frost"}>
                  {item.label}
                </Link>
              );
            })}
            <a href="https://github.com/Enginv1x/nulltrace-bnb" className="hover:text-frost">
              GitHub
            </a>
            {landing ? (
              <Link href="/console" className="btn-mix px-3 py-1.5 text-sm">
                Open live console
              </Link>
            ) : null}
            {dark ? <HeaderStatus /> : null}
          </nav>
        </div>
      </header>
      <main className={landing || pathname.startsWith("/report") ? "mx-auto max-w-6xl px-4 py-10" : "px-3 py-3 sm:px-4"}>
        {children}
      </main>
    </div>
  );
}
