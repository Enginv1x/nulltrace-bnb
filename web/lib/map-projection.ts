import { geoNaturalEarth1, type GeoProjection } from "d3-geo";

export const MAP_LAT_MAX = 75;
export const MAP_LAT_MIN = -45;

const CROP = {
  type: "Polygon" as const,
  coordinates: [
    [
      [-180, MAP_LAT_MAX],
      [180, MAP_LAT_MAX],
      [180, MAP_LAT_MIN],
      [-180, MAP_LAT_MIN],
      [-180, MAP_LAT_MAX],
    ],
  ],
};

export type MapPoint = { x: number; y: number };

export function createMapProjection(width: number, height: number, pad = 16): GeoProjection {
  const right = Math.max(pad + 1, width - pad);
  const bottom = Math.max(pad + 1, height - pad);
  return geoNaturalEarth1().fitExtent(
    [
      [pad, pad],
      [right, bottom],
    ],
    CROP,
  );
}

export function projectPoint(projection: GeoProjection, lon: number, lat: number): MapPoint | null {
  const point = projection([lon, lat]);
  if (!point) return null;
  return { x: point[0], y: point[1] };
}

export function inCrop(lat: number) {
  return lat <= MAP_LAT_MAX && lat >= MAP_LAT_MIN;
}
