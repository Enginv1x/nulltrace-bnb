export function nextBackoffMs(attempt: number): number {
  const step = Math.max(1, attempt);
  return Math.min(30_000, 1000 * 2 ** (step - 1));
}

export function tunnelShouldRestart(state: string | undefined): boolean {
  return state === "failed" || state === "shutdown" || state === "degraded";
}
