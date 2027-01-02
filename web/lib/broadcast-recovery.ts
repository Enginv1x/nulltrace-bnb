import { keccak256, type Hash, type Hex } from "viem";

const RECOVERABLE = /txpool is full|already known|replacement transaction underpriced|nonce too low|known transaction/i;

export function isRecoverableBroadcastError(err: unknown): boolean {
  return RECOVERABLE.test(errorText(err));
}

export function hashSignedTransaction(serialized: Hex): Hash {
  return keccak256(serialized);
}

export function canRetryBroadcast(input: { receiptFound: boolean; nonceBefore: bigint; nonceAfter: bigint }): boolean {
  return !input.receiptFound && input.nonceAfter <= input.nonceBefore;
}

export function redactSignedTransaction(message: string): string {
  return message.replace(/0x[0-9a-fA-F]{80,}/g, "[signed transaction omitted]");
}

function errorText(err: unknown): string {
  if (typeof err === "string") return err;
  if (err instanceof Error) {
    const cause = "cause" in err && err.cause instanceof Error ? ` ${err.cause.message}` : "";
    return `${err.message}${cause}`;
  }
  if (err && typeof err === "object" && "message" in err && typeof (err as { message: unknown }).message === "string") {
    return (err as { message: string }).message;
  }
  return "";
}
