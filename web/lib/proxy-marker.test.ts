import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { markerSeen, randomMarkerAddress } from "./proxy-marker";

describe("proxy marker", () => {
  it("accepts a health response that saw the exact address", () => {
    const marker = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    assert.equal(markerSeen({ sawMarker: true }, marker), true);
    assert.equal(
      markerSeen({ recent: [{ marker, params: [marker, "latest"] }] }, marker),
      true,
    );
    assert.equal(markerSeen({ sawMarker: false, recent: [] }, marker), false);
  });

  it("builds a 20-byte address from random bytes", () => {
    const bytes = Uint8Array.from({ length: 20 }, (_, index) => index);
    assert.equal(randomMarkerAddress(bytes), "0x000102030405060708090a0b0c0d0e0f10111213");
  });
});
