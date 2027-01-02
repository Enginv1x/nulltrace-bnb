export const PROXY_ADDRESS_SPACE = "loopback" as const;

export function proxyFetchInit(signal?: AbortSignal): RequestInit {
  return {
    method: "GET",
    cache: "no-store",
    signal,
    targetAddressSpace: PROXY_ADDRESS_SPACE,
  } as RequestInit;
}
