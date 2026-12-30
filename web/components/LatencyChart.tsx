type FlowStat = {
  name: string;
  mixnetWarmMedianMs: number;
  clearnetWarmMedianMs: number;
};

export function LatencyChart({ flows }: { flows: FlowStat[] }) {
  if (flows.length === 0) return null;
  const max = Math.max(1, ...flows.flatMap((flow) => [flow.mixnetWarmMedianMs, flow.clearnetWarmMedianMs]));
  const width = 520;
  const rowH = 36;
  const height = flows.length * rowH + 8;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="mt-3 w-full max-w-xl" role="img" aria-label="Warm median latency by flow">
      {flows.map((flow, index) => {
        const y = index * rowH + 8;
        const mixW = Math.max(2, (flow.mixnetWarmMedianMs / max) * 280);
        const clearW = Math.max(2, (flow.clearnetWarmMedianMs / max) * 280);
        return (
          <g key={flow.name}>
            <text x="0" y={y + 10} fill="#8aa0b5" fontSize="11" fontFamily="IBM Plex Mono, monospace">
              {flow.name}
            </text>
            <rect x="150" y={y} width={clearW} height="8" fill="#4de2ff" />
            <rect x="150" y={y + 12} width={mixW} height="8" fill="#3dffb0" />
          </g>
        );
      })}
    </svg>
  );
}
