import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isUnauthorized, walletErrorMessage } from "./wallet-error";

describe("walletErrorMessage", () => {
  it("turns a MetaMask rejection object into a readable sentence", () => {
    assert.equal(walletErrorMessage({ code: 4001, message: "User rejected the request." }), "The wallet rejected the request.");
  });

  it("does not render a bare object as [object Object]", () => {
    assert.equal(walletErrorMessage({}), "The wallet request failed.");
    assert.equal(walletErrorMessage({ code: 4200 }), "The wallet does not support this method.");
    assert.equal(walletErrorMessage({ code: 4902, message: "Unrecognized chain ID" }), "BSC Testnet is not added in the wallet yet.");
  });

  it("keeps a normal Error message", () => {
    assert.equal(walletErrorMessage(new Error("proxy did not see the marker")), "proxy did not see the marker");
  });

  it("recognizes MetaMask unauthorized errors", () => {
    assert.equal(isUnauthorized({ code: 4100, message: "Unauthorized" }), true);
    assert.equal(walletErrorMessage({ code: 4100 }), "The wallet has not authorized this request.");
  });
});
