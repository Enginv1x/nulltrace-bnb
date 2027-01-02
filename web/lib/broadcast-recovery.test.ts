import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { keccak256 } from "viem";
import {
  canRetryBroadcast,
  hashSignedTransaction,
  isRecoverableBroadcastError,
  redactSignedTransaction,
} from "./broadcast-recovery";

describe("broadcast recovery", () => {
  it("recognizes pool and replacement broadcast errors", () => {
    assert.equal(isRecoverableBroadcastError(new Error("txpool is full")), true);
    assert.equal(isRecoverableBroadcastError({ message: "already known" }), true);
    assert.equal(isRecoverableBroadcastError("replacement transaction underpriced"), true);
    assert.equal(isRecoverableBroadcastError(new Error("insufficient funds")), false);
  });

  it("hashes a signed transaction locally and hides the raw bytes", () => {
    const signed = `0x${"ab".repeat(60)}` as const;
    assert.equal(hashSignedTransaction(signed), keccak256(signed));
    assert.equal(redactSignedTransaction(`failed ${signed}`), "failed [signed transaction omitted]");
  });

  it("offers a retry only when no receipt arrived and the nonce did not advance", () => {
    assert.equal(canRetryBroadcast({ receiptFound: false, nonceBefore: 4n, nonceAfter: 4n }), true);
    assert.equal(canRetryBroadcast({ receiptFound: true, nonceBefore: 4n, nonceAfter: 5n }), false);
    assert.equal(canRetryBroadcast({ receiptFound: false, nonceBefore: 4n, nonceAfter: 5n }), false);
  });
});
