"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import landDots from "@/lib/land-dots.json";
import { layoutMapLabels } from "@/lib/map-labels";
import { createMapProjection, inCrop, projectPoint } from "@/lib/map-projection";

type Point = { lat: number; lon: number; label: string };
type XY = { x: number; y: number };

const LAND = (landDots as Array<[number, number]>).filter(([, lat]) => inCrop(lat));

function quad(a: XY, c: XY, b: XY, t: number) {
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
  const font = width < 640 ? 10 : Math.max(10, Math.min(12, width / 72));
  const labels = layoutMapLabels({
    width,
    height,
    font,
    start,
    end,
    hops,
    originLabel: origin?.label ?? "",
    exitCountry: exit?.label ?? "",
  });
  const originDot = projectPoint(projection, 0, 0);
  const stepDot = projectPoint(projection, 1.8, 0);
  const spacing = originDot && stepDot ? Math.hypot(stepDot.x - originDot.x, stepDot.y - originDot.y) : 3;
  const dotR = Math.max(0.8, spacing * 0.34);
  const dots = LAND.map(([lon, lat]) => projectPoint(projection, lon, lat)).filter((point): point is XY => point != null);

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
      {end && labels.rpc ? (
        <path d={`M ${end.x} ${end.y} L ${labels.rpc.x} ${labels.rpc.y}`} stroke="#5fb3a1" strokeWidth="1.6" />
      ) : null}
      {hops.map((hop, index) => {
        const label = labels.hops[index];
        return (
          <g key={index}>
            <circle cx={hop.x} cy={hop.y} r="4.5" fill="#111315" stroke="#f2b544" strokeWidth="1.6" />
            {label ? (
              <text x={label.x} y={label.y} textAnchor={label.anchor} fill="#f2b544" fontSize={font}>
                {label.text}
              </text>
            ) : null}
          </g>
        );
      })}
      {start && labels.you ? (
        <g>
          <circle cx={start.x} cy={start.y} r="5.5" fill="#e8e6e1" />
          <text x={labels.you.x} y={labels.you.y} textAnchor={labels.you.anchor} fill="#e8e6e1" fontSize={font + 1}>
            {labels.you.text}
          </text>
        </g>
      ) : null}
      {end && labels.exit ? (
        <g>
          <circle cx={end.x} cy={end.y} r="5.5" fill="#5fb3a1" />
          <text x={labels.exit.x} y={labels.exit.y} textAnchor={labels.exit.anchor} fill="#5fb3a1" fontSize={font + 1}>
            {labels.exit.text}
          </text>
        </g>
      ) : null}
      {labels.rpc ? (
        <g>
          <rect x={labels.rpc.x - 8} y={labels.rpc.y - 8} width="16" height="16" fill="#1a1d20" stroke="#5fb3a1" />
          <text
            x={labels.rpc.label.x}
            y={labels.rpc.label.y}
            textAnchor={labels.rpc.label.anchor}
            fill="#5fb3a1"
            fontSize={font + 1}
          >
            {labels.rpc.label.text}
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
