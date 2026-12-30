import { BSC_RPC_HOSTS, NYM_VALIDATOR_HOST } from "./constants";
import { hostOf, recordFlow } from "./flow-log";

const BLOCKED = new Set<string>(BSC_RPC_HOSTS);

let installed = false;
let nativeFetch: typeof fetch | null = null;

export type CspViolation = {
  blockedUri: string;
  violatedDirective: string;
  originalPolicy: string;
  timestamp: string;
};

const cspViolations: CspViolation[] = [];

export function getCspViolations() {
  return [...cspViolations];
}

export function getNativeFetch() {
  return nativeFetch;
}

declare global {
  interface Window {
    __nulltraceAudit?: {
      probeCspDirectRpc: () => Promise<unknown>;
      getCspViolations: () => unknown;
    };
  }
}

export class BlockedLeakError extends Error {
  constructor(url: string) {
    super(`BLOCKED LEAK: direct clearnet request to ${hostOf(url)} was intercepted before any byte left the browser`);
    this.name = "BlockedLeakError";
  }
}

function hostname(url: string) {
  try {
    return new URL(url, window.location.href).hostname;
  } catch {
    return "";
  }
}

export function isBscRpcUrl(url: string) {
  return BLOCKED.has(hostname(url));
}

function classifyBootstrap(url: string): boolean {
  const host = hostname(url);
  return host === NYM_VALIDATOR_HOST || host === "api.ipify.org" || url.startsWith("/") || host === window.location.host;
}

/** mixFetch does not use window.fetch, so wrapping fetch catches direct RPC leaks. */
export function installLeakGuard() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  nativeFetch = window.fetch.bind(window);

  document.addEventListener("securitypolicyviolation", (event) => {
    cspViolations.unshift({
      blockedUri: event.blockedURI,
      violatedDirective: event.violatedDirective,
      originalPolicy: event.originalPolicy,
      timestamp: new Date().toISOString(),
    });
    if (cspViolations.length > 50) cspViolations.pop();
  });

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const started = performance.now();

    if (isBscRpcUrl(url)) {
      recordFlow({
        method: guessMethod(init, input),
        host: hostOf(url),
        transport: "BLOCKED LEAK",
        exitIp: null,
        latencyMs: Math.round(performance.now() - started),
        detail: "fail-closed guard blocked direct BSC RPC",
        request: typeof init?.body === "string" ? init.body : undefined,
      });
      throw new BlockedLeakError(url);
    }

    const response = await nativeFetch!(input, init);
    if (classifyBootstrap(url) && hostname(url) !== window.location.hostname) {
      recordFlow({
        method: (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase(),
        host: hostOf(url),
        transport: hostname(url) === "api.ipify.org" ? "DIRECT CLEARNET" : "BOOTSTRAP EXCEPTION",
        exitIp: null,
        latencyMs: Math.round(performance.now() - started),
      });
    }
    return response;
  };

  const xhrOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method: string, url: string | URL, ...rest: unknown[]) {
    const href = String(url);
    if (isBscRpcUrl(href)) {
      recordFlow({
        method,
        host: hostOf(href),
        transport: "BLOCKED LEAK",
        exitIp: null,
        latencyMs: 0,
        detail: "fail-closed XHR guard",
      });
      throw new BlockedLeakError(href);
    }
    return xhrOpen.apply(this, [method, url, ...(rest as [boolean?, string?, string?])] as never);
  };

  const OriginalWebSocket = window.WebSocket;
  class GuardedWebSocket extends OriginalWebSocket {
    constructor(url: string | URL, protocols?: string | string[]) {
      super(url, protocols);
      recordFlow({
        method: "WebSocket",
        host: hostOf(String(url)),
        transport: "BOOTSTRAP EXCEPTION",
        exitIp: null,
        latencyMs: 0,
        detail: "websocket observed by the leak guard",
      });
    }
  }
  window.WebSocket = GuardedWebSocket;
}

function guessMethod(init: RequestInit | undefined, input: RequestInfo | URL) {
  if (init?.body && typeof init.body === "string") {
    try {
      const parsed = JSON.parse(init.body) as { method?: string };
      if (parsed.method) return parsed.method;
    } catch {
      // Fall through to the HTTP method.
    }
  }
  if (input instanceof Request) return input.method;
  return (init?.method ?? "GET").toUpperCase();
}
