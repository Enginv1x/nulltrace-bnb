export function percentile(values, p) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
}

export function median(values) {
  return percentile(values, 50);
}

export function summarize(samples) {
  const cold = samples[0] ?? null;
  const warm = samples.slice(1);
  return {
    samples,
    coldMs: cold,
    warmMedianMs: median(warm),
    warmP95Ms: percentile(warm, 95),
    medianMs: median(samples),
    p95Ms: percentile(samples, 95),
  };
}
