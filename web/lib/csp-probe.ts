import { PRIMARY_RPC } from "./constants";
import { getCspViolations, getNativeFetch, type CspViolation } from "./leak-guard";

export async function probeCspDirectRpc(): Promise<{ blocked: boolean; violations: CspViolation[]; error: string | null }> {
  const nativeFetch = getNativeFetch();
  if (!nativeFetch) {
    return { blocked: false, violations: getCspViolations(), error: "leak guard is not installed" };
  }

  const before = getCspViolations().length;
  let error: string | null = null;
  try {
    await nativeFetch(PRIMARY_RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
    });
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }

  await new Promise((resolve) => window.setTimeout(resolve, 100));
  const violations = getCspViolations();
  return {
    blocked: violations.length > before || Boolean(error),
    violations,
    error,
  };
}
