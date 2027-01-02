import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PROXY_ADDRESS_SPACE, proxyFetchInit } from "./proxy-fetch";

describe("proxy fetch", () => {
  it("asks Chrome for loopback access when calling 127.0.0.1", () => {
    const init = proxyFetchInit() as RequestInit & { targetAddressSpace?: string };
    assert.equal(PROXY_ADDRESS_SPACE, "loopback");
    assert.equal(init.targetAddressSpace, "loopback");
    assert.notEqual(init.targetAddressSpace, "local");
  });
});
