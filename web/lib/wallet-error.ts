export function walletErrorCode(err: unknown): number | undefined {
  let current: unknown = err;
  for (let i = 0; i < 5 && current && typeof current === "object"; i += 1) {
    if ("code" in current && typeof (current as { code: unknown }).code === "number") {
      return (current as { code: number }).code;
    }
    current = "cause" in current ? (current as { cause: unknown }).cause : undefined;
  }
  return undefined;
}

export function walletErrorMessage(err: unknown): string {
  return redactSignedTransaction(walletErrorMessageRaw(err));
}

function walletErrorMessageRaw(err: unknown): string {
  const code = walletErrorCode(err);
  if (code === 4001) return "The wallet rejected the request.";
  if (code === 4100) return "The wallet has not authorized this request.";
  if (code === 4200) return "The wallet does not support this method.";
  if (code === 4900) return "The wallet is disconnected from the chain.";
  if (code === 4901) return "The wallet is not connected to the requested chain.";
  if (code === 4902) return "BSC Testnet is not added in the wallet yet.";
  if (code === -32601) return "The wallet does not support this method.";

  const message = readMessage(err);
  if (message) {
    if (/user rejected|rejected the request|denied/i.test(message)) return "The wallet rejected the request.";
    if (/not supported|unsupported method|method not found/i.test(message)) {
      return "The wallet does not support this method.";
    }
    if (/unrecognized chain|unknown chain|4902/i.test(message)) return "BSC Testnet is not added in the wallet yet.";
    return message;
  }
  return "The wallet request failed.";
}

export function isUnauthorized(err: unknown): boolean {
  return walletErrorCode(err) === 4100;
}

export function isUserRejected(err: unknown): boolean {
  const code = walletErrorCode(err);
  if (code === 4001) return true;
  const message = readMessage(err);
  return Boolean(message && /user rejected|rejected the request|denied/i.test(message));
}

function redactSignedTransaction(message: string): string {
  return message.replace(/0x[0-9a-fA-F]{80,}/g, "[signed transaction omitted]");
}

function readMessage(err: unknown): string | null {
  if (typeof err === "string" && err.trim() && err !== "[object Object]") return err.trim();
  if (err instanceof Error && err.message && err.message !== "[object Object]") {
    const cause = "cause" in err ? readMessage(err.cause) : null;
    return cause && !err.message.includes(cause) ? `${err.message} ${cause}` : err.message;
  }
  if (err && typeof err === "object") {
    const record = err as { message?: unknown; data?: { message?: unknown }; cause?: unknown };
    if (typeof record.message === "string" && record.message.trim() && record.message !== "[object Object]") {
      return record.message.trim();
    }
    if (typeof record.data?.message === "string" && record.data.message.trim()) return record.data.message.trim();
    if (record.cause) return readMessage(record.cause);
  }
  return null;
}
