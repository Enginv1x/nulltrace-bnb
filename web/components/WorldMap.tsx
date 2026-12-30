"use client";

import landDots from "@/lib/land-dots.json";

type Point = { lat: number; lon: number; label: string };

const WIDTH = 900;
const HEIGHT = 460;
const LON_MIN = -170;
const LON_MAX = 190;
const LAT_MAX = 72;
const LAT_MIN = -40;

function project(lon: number, lat: number) {
  return {
    x: ((lon - LON_MIN) / (LON_MAX - LON_MIN)) * WIDTH,
    y: ((LAT_MAX - lat) / (LAT_MAX - LAT_MIN)) * HEIGHT,
  };
}

function quad(a: { x: number; y: number }, c: { x: number; y: number }, b: { x: number; y: number }, t: number) {
  const x = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * c.x + t * t * b.x;
  const y = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * c.y + t * t * b.y;
  return { x, y };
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
  const start = origin ? project(origin.lon, origin.lat) : null;
  const end = exit ? project(exit.lon, exit.lat) : null;
  const control =
    start && end
      ? { x: (start.x + end.x) / 2, y: Math.min(start.y, end.y) - 48 }
      : null;
  const hops = start && end && control ? [0.32, 0.5, 0.68].map((t) => quad(start, control, end, t)) : [];
  const rpc = end ? { x: Math.min(WIDTH - 28, end.x + 54), y: end.y + 18 } : null;

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className="h-full w-full"
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="Route from the visitor location to the Nym exit gateway"
    >
      {(landDots as Array<[number, number]>)
        .filter(([, lat]) => lat <= LAT_MAX && lat >= LAT_MIN)
        .map(([lon, lat]) => {
          const { x, y } = project(lon, lat);
          return <circle key={`${lon}:${lat}`} cx={x} cy={y} r="1.7" fill="#3d444b" />;
        })}
      {start && end && control ? (
        <path
          d={`M ${start.x} ${start.y} Q ${control.x} ${control.y} ${end.x} ${end.y}`}
          fill="none"
          stroke="#f2b544"
          strokeWidth="1.8"
          className="route-draw"
        />
      ) : null}
      {end && rpc ? <path d={`M ${end.x} ${end.y} L ${rpc.x} ${rpc.y}`} stroke="#5fb3a1" strokeWidth="1.4" /> : null}
      {hops.map((hop, index) => (
        <g key={index}>
          <circle cx={hop.x} cy={hop.y} r="4" fill="#111315" stroke="#f2b544" strokeWidth="1.4" />
          <text x={hop.x} y={hop.y + (index === 2 ? 18 : -10)} textAnchor="middle" fill="#f2b544" fontSize="11">
            mix layer {index + 1}
          </text>
        </g>
      ))}
      {start && origin ? (
        <g>
          <circle cx={start.x} cy={start.y} r="5" fill="#e8e6e1" />
          <text x={start.x - 8} y={start.y + 18} textAnchor="end" fill="#e8e6e1" fontSize="12">
            You ({origin.label})
          </text>
        </g>
      ) : null}
      {end && exit ? (
        <g>
          <circle cx={end.x} cy={end.y} r="5" fill="#5fb3a1" />
          <text x={end.x} y={end.y - 12} textAnchor="middle" fill="#5fb3a1" fontSize="12">
            Exit gateway ({exit.label})
          </text>
        </g>
      ) : null}
      {rpc ? (
        <g>
          <rect x={rpc.x - 7} y={rpc.y - 7} width="14" height="14" fill="#1a1d20" stroke="#5fb3a1" />
          <text x={rpc.x + 12} y={rpc.y + 16} fill="#5fb3a1" fontSize="12">
            BSC RPC
          </text>
        </g>
      ) : null}
      {connecting ? (
        <text x="18" y="28" fill="#8a8f94" fontSize="13">
          Connecting the mixnet tunnel
        </text>
      ) : null}
    </svg>
  );
}
