import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { layoutMapLabels } from "./map-labels";

function overlaps(a: { x: number; y: number; text: string; anchor: string }, b: { x: number; y: number; text: string; anchor: string }, font: number) {
  const width = (label: { text: string }) => label.text.length * font * 0.58;
  const box = (label: { x: number; y: number; text: string; anchor: string }) => {
    const w = width(label);
    const left = label.anchor === "middle" ? label.x - w / 2 : label.anchor === "end" ? label.x - w : label.x;
    return { left, right: left + w, top: label.y - font, bottom: label.y + 2 };
  };
  const A = box(a);
  const B = box(b);
  return !(A.right + 2 < B.left || B.right + 2 < A.left || A.bottom + 2 < B.top || B.bottom + 2 < A.top);
}

describe("map labels", () => {
  it("hides mix-layer text when hops sit closer than 40px", () => {
    const layout = layoutMapLabels({
      width: 800,
      height: 480,
      font: 12,
      start: { x: 200, y: 180 },
      end: { x: 250, y: 190 },
      hops: [
        { x: 214, y: 176 },
        { x: 226, y: 174 },
        { x: 238, y: 178 },
      ],
      originLabel: "Columbus",
      exitCountry: "US",
    });
    assert.equal(layout.showHopLabels, false);
    assert.deepEqual(layout.hops, [null, null, null]);
    assert.ok(layout.you && layout.exit);
    assert.equal(overlaps(layout.you, layout.exit, 12), false);
  });

  it("shows only You and Exit labels on narrow maps", () => {
    const layout = layoutMapLabels({
      width: 390,
      height: 280,
      font: 11,
      start: { x: 80, y: 90 },
      end: { x: 250, y: 100 },
      hops: [
        { x: 130, y: 70 },
        { x: 170, y: 64 },
        { x: 210, y: 72 },
      ],
      originLabel: "Columbus",
      exitCountry: "RO",
    });
    assert.equal(layout.showHopLabels, false);
    assert.equal(layout.you?.text, "You");
    assert.equal(layout.exit?.text, "Exit (RO)");
    assert.ok(layout.rpc);
    assert.ok(Math.hypot(layout.rpc.x - 250, layout.rpc.y - 100) > 20);
  });

  it("keeps exit, mix layer, and BSC RPC labels apart on a wide route", () => {
    const layout = layoutMapLabels({
      width: 900,
      height: 520,
      font: 12,
      start: { x: 220, y: 180 },
      end: { x: 520, y: 150 },
      hops: [
        { x: 310, y: 120 },
        { x: 390, y: 100 },
        { x: 470, y: 118 },
      ],
      originLabel: "Columbus",
      exitCountry: "RO",
    });
    assert.equal(layout.showHopLabels, true);
    assert.equal(layout.hops[0]?.text, "mix layer 1");
    assert.ok(layout.hops[0] && layout.hops[1] && layout.exit && layout.rpc);
    assert.ok(layout.hops[0].y < 120);
    assert.ok(layout.hops[1].y > 100);
    assert.equal(overlaps(layout.hops[2]!, layout.exit, 12), false);
    assert.equal(overlaps(layout.exit, layout.rpc.label, 12), false);
  });
});
