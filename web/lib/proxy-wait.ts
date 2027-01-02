export const PERMISSION_WAIT_MS = 30_000;

export function shouldKeepWaitingForProxy(input: {
  reachable: boolean;
  timedOut: boolean;
  elapsedMs: number;
}): boolean {
  return !input.reachable && input.timedOut && input.elapsedMs < PERMISSION_WAIT_MS;
}
