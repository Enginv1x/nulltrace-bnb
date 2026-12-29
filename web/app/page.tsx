import { LeakDemo } from "@/components/LeakDemo";
import { PacketFlowInspector } from "@/components/PacketFlowInspector";

export default function HomePage() {
  return (
    <div className="space-y-6">
      <section className="panel overflow-hidden p-5 sm:p-8">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-cyan">Nym Network Privacy Track</p>
        <h1 className="mt-3 max-w-3xl text-3xl font-semibold leading-tight sm:text-5xl">Zero IP Trace on BNB Chain</h1>
        <p className="mt-4 max-w-2xl text-base text-mist sm:text-lg">
          NullTrace routes every BSC Testnet JSON-RPC read and broadcast through the Nym mixnet, then fail-closes any
          direct clearnet bypass. Judges can watch the tunnel, inspect packets, and settle private invoices without
          exposing a source IP to the RPC provider.
        </p>
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <Stat label="Transport" value="Nym mix-fetch 3.1.2" />
          <Stat label="Chain" value="BSC Testnet · 97" />
          <Stat label="Fallback" value="Fail-closed" />
        </div>
      </section>
      <LeakDemo />
      <PacketFlowInspector />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-obsidian/60 px-4 py-3">
      <div className="font-mono text-[11px] uppercase tracking-wide text-mist">{label}</div>
      <div className="mt-1 text-sm text-frost">{value}</div>
    </div>
  );
}
