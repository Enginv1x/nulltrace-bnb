"use client";

import Link from "next/link";
import { useAccount } from "wagmi";
import { useSession } from "@/hooks/useSession";
import latency from "@/public/evidence/latency-bench.json";
import leak from "@/public/evidence/leak-audit.json";

function place(city: string | null | undefined, country: string | null | undefined) {
  if (city && country) return `${city}, ${country}`;
  return country ?? city ?? "location unavailable";
}

export default function HomePage() {
  const session = useSession();
  const { address } = useAccount();
  const connecting = session.tunnel.state !== "ready";
  const direct = session.attribution?.direct;
  const exit = session.attribution?.exit;
  const nym = session.attribution?.nym;

  return (
    <div className="space-y-16">
      <section className="max-w-3xl">
        <h1 className="text-5xl font-semibold leading-[0.95] tracking-tight sm:text-7xl">
          Your RPC provider knows where you live.
          <span className="mt-2 block text-[#ff5a1f]">Not anymore.</span>
        </h1>
        <p className="mt-6 max-w-xl text-lg text-mist">
          I built NullTrace so a BSC Testnet RPC sees the Nym exit, not your address. The entry gateway still sees your
          IP while the tunnel starts.
        </p>
      </section>

      <section className="panel p-5 sm:p-8">
        <div className="flex items-center gap-2 text-sm font-medium">
          <span className="inline-block h-2 w-2 bg-[#ff5a1f]" />
          What the RPC provider sees
        </div>
        {connecting ? (
          <p className="mt-4 text-sm text-mist">Connecting the mixnet tunnel. The first setup usually takes about 10 seconds.</p>
        ) : null}
        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_140px_1fr] lg:items-stretch">
          <article className="flex min-h-[320px] flex-col border border-line p-4 lg:min-h-full">
            <h2 className="text-sm font-medium text-[#ff5a1f]">Without NullTrace</h2>
            <pre className="mt-3 overflow-auto font-mono text-xs leading-6">
{`{
  "method": "eth_call",
  "ip": "${direct?.ip ?? session.directIp ?? "looking up"}",
  "location": "${place(direct?.city, direct?.country)}",
  "isp": "${direct?.org ?? "looking up"}",
  "wallet": "${address ?? "not connected"}"
}`}
            </pre>
          </article>
          <div className="flex flex-col items-center justify-center gap-3 px-2">
            <div className={`path-line w-full ${connecting ? "is-connecting" : ""}`}>
              <span style={{ left: "18%" }} />
              <span style={{ left: "46%" }} />
              <span style={{ left: "74%" }} />
            </div>
            <div className="flex w-full justify-between font-mono text-[10px] text-mist">
              <span>mix 1</span>
              <span>mix 2</span>
              <span>mix 3</span>
            </div>
          </div>
          <article className="flex min-h-[320px] flex-col border border-line p-4 lg:min-h-full">
            <h2 className="text-sm font-medium">With NullTrace</h2>
            <pre className="mt-3 overflow-auto font-mono text-xs leading-6">
{`{
  "method": "eth_call",
  "ip": "${exit?.ip ?? session.exitIp ?? (connecting ? "connecting" : "unavailable")}",
  "location": "`}
              <span className="redact" aria-label="location redacted" />
{`",
  "isp": "`}
              <span className="redact" aria-label="ISP redacted" />
{`",
  "wallet": "${address ?? "not connected"}"
}`}
            </pre>
            <p className="mt-3 text-sm text-[#ff5a1f]">
              {nym
                ? `Nym exit node, ${nym.country ?? "country unavailable"}`
                : connecting
                  ? "Waiting for the exit node"
                  : "Exit attribution unavailable"}
            </p>
            {nym?.identityKey ? <p className="mt-1 font-mono text-[11px] text-mist">{nym.identityKey}</p> : null}
          </article>
        </div>
      </section>

      <section className="grid gap-8 md:grid-cols-3">
        <article>
          <h2 className="text-lg font-semibold">Local proxy</h2>
          <p className="mt-2 text-sm text-mist">
            Point an existing wallet at <span className="font-mono">http://127.0.0.1:8545</span>. The proxy forwards JSON-RPC
            through Nym and refuses a clearnet fallback.
          </p>
        </article>
        <article>
          <h2 className="text-lg font-semibold">Drop-in for dApps</h2>
          <p className="mt-2 text-sm text-mist">
            Reads use mixFetch. Writes sign offline when the wallet allows it, otherwise they stay on the local proxy after the proxy confirms a fresh wallet marker.
          </p>
        </article>
        <article>
          <h2 className="text-lg font-semibold">Live console</h2>
          <p className="mt-2 text-sm text-mist">
            Watch the real route, request feed, and session latency. Inject a direct RPC call to confirm it is blocked.
          </p>
        </article>
      </section>

      <section className="border-t border-line pt-10">
        <h2 className="text-lg font-semibold">Recorded evidence</h2>
        <p className="mt-2 max-w-2xl text-sm text-mist">
          The leak audit recorded {leak.bscRpcRequests} browser-direct BSC RPC requests. Warm mixnet medians from the
          committed benchmark: eth_chainId {latency.flows[0]?.mixnet.warmMedianMs} ms, eth_getBalance{" "}
          {latency.flows[1]?.mixnet.warmMedianMs} ms. The first mixnet call after tunnel setup is slower; that cold start
          is in the report.
        </p>
        <div className="mt-4 flex flex-wrap gap-4 text-sm">
          <Link href="/report" className="underline">
            Read the measurement note
          </Link>
          <a href="https://github.com/Enginv1x/nulltrace-bnb" className="underline">
            Source on GitHub
          </a>
        </div>
      </section>
    </div>
  );
}
