"use client";

import landDots from "@/lib/land-dots.json";

type Point = { lat: number; lon: number; label: string };

function project(lon: number, lat: number, width: number, height: number) {
  const x = ((lon + 180) / 360) * width;
  const y = ((90 - lat) / 180) * height;
  return { x, y };
}

function arcPoints(from: Point, to: Point, width: number, height: number) {
  const a = project(from.lon, from.lat, width, height);
  const b = project(to.lon, to.lat, width, height);
  const mx = (a.x + b.x) / 2;
  const my = Math.min(a.y, b.y) - 36;
  return { a, b, mx, my };
}

export function WorldMap({
  origin,
  exit,
  connecting,
}: {
  origin: Point | null;
  exit: Point | null;
  connecting: boolean;
}) {
  const width = 720;
  const height = 360;
  const route = origin && exit ? arcPoints(origin, exit, width, height) : null;
  const hops = route
    ? [0.28, 0.5, 0.72].map((t) => {
        const x = (1 - t) * (1 - t) * route.a.x + 2 * (1 - t) * t * route.mx + t * t * route.b.x;
        const y = (1 - t) * (1 - t) * route.a.y + 2 * (1 - t) * t * route.my + t * t * route.b.y;
        return { x, y };
      })
    : [];

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Route from visitor location to Nym exit">
      {(landDots as Array<[number, number]>).map(([lon, lat]) => {
        const { x, y } = project(lon, lat, width, height);
        return <circle key={`${lon}:${lat}`} cx={x} cy={y} r="1.15" fill="#3a4046" />;
      })}
      {route ? (
        <path
          d={`M ${route.a.x} ${route.a.y} Q ${route.mx} ${route.my} ${route.b.x} ${route.b.y}`}
          fill="none"
          stroke="#f2b544"
          strokeWidth="1.4"
        />
      ) : null}
      {hops.map((hop, index) => (
        <g key={index}>
          <circle cx={hop.x} cy={hop.y} r="3.2" fill="#111315" stroke="#f2b544" strokeWidth="1.2" />
        </g>
      ))}
      {origin ? (
        <g>
          <circle cx={project(origin.lon, origin.lat, width, height).x} cy={project(origin.lon, origin.lat, width, height).y} r="4" fill="#e8e6e1" />
          <text
            x={project(origin.lon, origin.lat, width, height).x + 8}
            y={project(origin.lon, origin.lat, width, height).y - 8}
            fill="#e8e6e1"
            fontSize="11"
          >
            {origin.label}
          </text>
        </g>
      ) : null}
      {exit ? (
        <g>
          <circle cx={project(exit.lon, exit.lat, width, height).x} cy={project(exit.lon, exit.lat, width, height).y} r="4" fill="#5fb3a1" />
          <text
            x={project(exit.lon, exit.lat, width, height).x + 8}
            y={project(exit.lon, exit.lat, width, height).y - 8}
            fill="#5fb3a1"
            fontSize="11"
          >
            {exit.label}
          </text>
        </g>
      ) : null}
      {connecting ? (
        <text x="16" y="24" fill="#8a8f94" fontSize="12">
          Connecting the mixnet tunnel
        </text>
      ) : null}
    </svg>
  );
}
