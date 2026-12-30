"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import landDots from "@/lib/land-dots.json";
import { createMapProjection, inCrop, projectPoint } from "@/lib/map-projection";

type Point = { lat: number; lon: number; label: string };

const LAND = (landDots as Array<[number, number]>).filter(([, lat]) => inCrop(lat));

function quad(a: { x: number; y: number }, c: { x: number; y: number }, b: { x: number; y: number }, t: number) {
  const x = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * c.x + t * t * b.x;
  const y = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * c.y + t * t * b.y;
  return { x, y };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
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
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 900, height: 520 });

  useEffect(() => {
    const node = svgRef.current;
    if (!node) return;
    const update = () => {
      const rect = node.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const { width, height } = size;
  const projection = useMemo(() => createMapProjection(width, height), [width, height]);
  const start = origin ? projectPoint(projection, origin.lon, origin.lat) : null;
  const end = exit ? projectPoint(projection, exit.lon, exit.lat) : null;
  const control =
    start && end ? { x: (start.x + end.x) / 2, y: Math.min(start.y, end.y) - Math.max(28, height * 0.08) } : null;
  const hops = start && end && control ? [0.3, 0.5, 0.7].map((t) => quad(start, control, end, t)) : [];
  const rpc = end
    ? {
        x: clamp(end.x + 46, 24, width - 72),
        y: clamp(end.y + 16, 24, height - 24),
      }
    : null;
  const font = width < 480 ? 9 : Math.max(10, Math.min(12, width / 72));
  const originDot = projectPoint(projection, 0, 0);
  const stepDot = projectPoint(projection, 1.8, 0);
  const spacing = originDot && stepDot ? Math.hypot(stepDot.x - originDot.x, stepDot.y - originDot.y) : 3;
  const dotR = Math.max(0.8, spacing * 0.34);
  const dots = LAND.map(([lon, lat]) => projectPoint(projection, lon, lat)).filter(
    (point): point is { x: number; y: number } => point != null,
  );

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${width} ${height}`}
      className="h-full w-full"
      role="img"
      aria-label="Route from the visitor location to the Nym exit gateway"
    >
      {dots.map((point, index) => (
        <circle key={index} cx={point.x} cy={point.y} r={dotR} fill="#6b7580" />
      ))}
      {start && end && control ? (
        <path
          d={`M ${start.x} ${start.y} Q ${control.x} ${control.y} ${end.x} ${end.y}`}
          fill="none"
          stroke="#f2b544"
          strokeWidth="2.2"
          className="route-draw"
        />
      ) : null}
      {end && rpc ? <path d={`M ${end.x} ${end.y} L ${rpc.x} ${rpc.y}`} stroke="#5fb3a1" strokeWidth="1.6" /> : null}
      {hops.map((hop, index) => {
        const compact = width < 480;
        const label =
          index === 0
            ? { x: hop.x - 6, y: hop.y - (compact ? 11 : 14), anchor: "end" as const }
            : index === 1
              ? { x: hop.x, y: hop.y - (compact ? 18 : 16), anchor: "middle" as const }
              : { x: hop.x + (compact ? 2 : 8), y: hop.y + (compact ? 22 : 20), anchor: "start" as const };
        return (
          <g key={index}>
            <circle cx={hop.x} cy={hop.y} r="4.5" fill="#111315" stroke="#f2b544" strokeWidth="1.6" />
            <text
              x={clamp(label.x, 8, width - 8)}
              y={clamp(label.y, 14, height - 8)}
              textAnchor={label.anchor}
              fill="#f2b544"
              fontSize={font}
            >
              mix layer {index + 1}
            </text>
          </g>
        );
      })}
      {start && origin ? (
        <g>
          <circle cx={start.x} cy={start.y} r="5.5" fill="#e8e6e1" />
          <text
            x={clamp(start.x, 78, width - 78)}
            y={clamp(start.y + (width < 480 ? 16 : 20), 18, height - 10)}
            textAnchor="middle"
            fill="#e8e6e1"
            fontSize={font + 1}
          >
            You ({origin.label})
          </text>
        </g>
      ) : null}
      {end && exit ? (
        <g>
          <circle cx={end.x} cy={end.y} r="5.5" fill="#5fb3a1" />
          <text
            x={clamp(end.x + (width < 480 ? 16 : 12), 12, width - 128)}
            y={clamp(end.y - (width < 480 ? 22 : 16), 16, height - 12)}
            textAnchor="start"
            fill="#5fb3a1"
            fontSize={font + 1}
          >
            Exit gateway ({exit.label})
          </text>
        </g>
      ) : null}
      {rpc ? (
        <g>
          <rect x={rpc.x - 8} y={rpc.y - 8} width="16" height="16" fill="#1a1d20" stroke="#5fb3a1" />
          <text x={clamp(rpc.x + 12, 12, width - 62)} y={clamp(rpc.y + (width < 480 ? 16 : 4), 16, height - 8)} fill="#5fb3a1" fontSize={font + 1}>
            BSC RPC
          </text>
        </g>
      ) : null}
      {connecting ? (
        <text x="16" y="24" fill="#8a8f94" fontSize="13">
          Connecting the mixnet tunnel
        </text>
      ) : null}
    </svg>
  );
}
