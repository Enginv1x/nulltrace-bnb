import { BSC_RPC_HOSTS } from "./constants.js";

const BLOCKED_HOSTS = new Set<string>(BSC_RPC_HOSTS);

export class ClearnetLeakError extends Error {
  readonly host: string;
  readonly url: string;

  constructor(url: string, host: string) {
    super(`fail-closed leak guard blocked direct clearnet request to ${host}`);
    this.name = "ClearnetLeakError";
    this.url = url;
    this.host = host;
  }
}

function hostnameOf(url: string): string {
  return new URL(url).hostname;
}

export function isBlockedRpcHost(url: string): boolean {
  try {
    return BLOCKED_HOSTS.has(hostnameOf(url));
  } catch {
    return false;
  }
}

/** Direct fetch is never used for JSON-RPC. Mixnet forwarding goes through mixFetch only. */
export async function guardedDirectFetch(url: string, _init?: RequestInit): Promise<Response> {
  throw new ClearnetLeakError(url, hostnameOf(url));
}

export function assertMixnetOnly(usingMixFetch: boolean): void {
  if (!usingMixFetch) {
    throw new Error("fail-closed leak guard: refusing non-mixnet RPC transport");
  }
}
