#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { geoContains } from "d3-geo";
import { feature } from "topojson-client";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const topology = JSON.parse(await readFile(path.join(ROOT, "node_modules/world-atlas/land-110m.json"), "utf8"));
const land = feature(topology, topology.objects.land);

const dots = [];
for (let lat = -56; lat <= 78; lat += 1.8) {
  for (let lon = -168; lon <= 180; lon += 1.8) {
    if (geoContains(land, [lon, lat])) {
      dots.push([Number(lon.toFixed(1)), Number(lat.toFixed(1))]);
    }
  }
}

const out = path.join(ROOT, "web/lib/land-dots.json");
await writeFile(out, `${JSON.stringify(dots)}\n`);
process.stdout.write(`wrote ${dots.length} land dots to ${out}\n`);
