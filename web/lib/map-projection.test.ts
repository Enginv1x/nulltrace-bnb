import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { createMapProjection, inCrop, projectPoint } from "./map-projection";

const WIDTH = 900;
const HEIGHT = 520;
const ROOT = path.dirname(fileURLToPath(import.meta.url));

const PLACES = {
  abuja: { lon: 7.49, lat: 9.06 },
  columbus: { lon: -83.0, lat: 39.96 },
  bucharest: { lon: 26.1, lat: 44.43 },
};

async function landDots() {
  const raw = JSON.parse(await readFile(path.join(ROOT, "land-dots.json"), "utf8")) as Array<[number, number]>;
  return raw.filter(([, lat]) => inCrop(lat));
}

function nearestDistance(point: { x: number; y: number }, dots: Array<{ x: number; y: number }>) {
  let best = Infinity;
  for (const dot of dots) {
    const distance = Math.hypot(dot.x - point.x, dot.y - point.y);
    if (distance < best) best = distance;
  }
  return best;
}

describe("map projection", () => {
  it("places known cities on land in the expected panel regions", async () => {
    const projection = createMapProjection(WIDTH, HEIGHT);
    const dots = (await landDots())
      .map(([lon, lat]) => projectPoint(projection, lon, lat))
      .filter((point): point is { x: number; y: number } => point != null);

    const columbus = projectPoint(projection, PLACES.columbus.lon, PLACES.columbus.lat);
    const abuja = projectPoint(projection, PLACES.abuja.lon, PLACES.abuja.lat);
    const bucharest = projectPoint(projection, PLACES.bucharest.lon, PLACES.bucharest.lat);
    assert.ok(columbus && abuja && bucharest);

    assert.ok(columbus.x < WIDTH * 0.4, "Columbus should land in the western panel");
    assert.ok(columbus.y < HEIGHT * 0.45, "Columbus should land in the northern panel");
    assert.ok(bucharest.x > WIDTH * 0.52, "Bucharest should land east of centre");
    assert.ok(bucharest.y < HEIGHT * 0.42, "Bucharest should land in the northern panel");
    assert.ok(abuja.x > columbus.x && abuja.x < bucharest.x, "Abuja should sit between Ohio and Romania");
    assert.ok(abuja.y > bucharest.y, "Abuja should sit south of Bucharest");

    for (const [name, point] of [
      ["Columbus", columbus],
      ["Abuja", abuja],
      ["Bucharest", bucharest],
    ] as const) {
      assert.ok(nearestDistance(point, dots) < 12, `${name} should land inside the land-dot region`);
    }
  });

  it("keeps the same geographic layout when the panel size changes", () => {
    const wide = createMapProjection(900, 520);
    const tall = createMapProjection(420, 640);
    const a = projectPoint(wide, PLACES.columbus.lon, PLACES.columbus.lat);
    const b = projectPoint(wide, PLACES.bucharest.lon, PLACES.bucharest.lat);
    const c = projectPoint(tall, PLACES.columbus.lon, PLACES.columbus.lat);
    const d = projectPoint(tall, PLACES.bucharest.lon, PLACES.bucharest.lat);
    assert.ok(a && b && c && d);
    assert.ok(a.x < b.x && c.x < d.x);
    assert.ok(a.y < HEIGHT && c.y < 640);
  });
});
