export type XY = { x: number; y: number };

export type MapLabel = {
  text: string;
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
};

export type MapLabelLayout = {
  showHopLabels: boolean;
  hops: Array<MapLabel | null>;
  you: MapLabel | null;
  exit: MapLabel | null;
  rpc: { x: number; y: number; label: MapLabel } | null;
};

type Box = { left: number; top: number; right: number; bottom: number };

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function distance(a: XY, b: XY) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function textWidth(text: string, font: number) {
  return Math.max(font, text.length * font * 0.58);
}

function labelBox(label: MapLabel, font: number): Box {
  const width = textWidth(label.text, font);
  const left = label.anchor === "middle" ? label.x - width / 2 : label.anchor === "end" ? label.x - width : label.x;
  return { left, top: label.y - font, right: left + width, bottom: label.y + 2 };
}

function overlaps(a: Box, b: Box, pad = 3) {
  return !(a.right + pad < b.left || b.right + pad < a.left || a.bottom + pad < b.top || b.bottom + pad < a.top);
}

function inside(box: Box, width: number, height: number) {
  return box.left >= 4 && box.right <= width - 4 && box.top >= 4 && box.bottom <= height - 4;
}

function place(
  text: string,
  font: number,
  width: number,
  height: number,
  candidates: MapLabel[],
  occupied: Box[],
): MapLabel {
  for (const candidate of candidates) {
    const box = labelBox(candidate, font);
    if (inside(box, width, height) && occupied.every((other) => !overlaps(box, other))) return candidate;
  }
  const fallback = candidates[0];
  return {
    ...fallback,
    x: clamp(fallback.x, 8, width - 8),
    y: clamp(fallback.y, font + 4, height - 6),
  };
}

export function layoutMapLabels(input: {
  width: number;
  height: number;
  font: number;
  start: XY | null;
  end: XY | null;
  hops: XY[];
  originLabel: string;
  exitCountry: string;
}): MapLabelLayout {
  const { width, height, font, start, end, hops } = input;
  const compact = width < 640;
  const hopGap =
    hops.length >= 2
      ? Math.min(...hops.slice(1).map((hop, index) => distance(hops[index], hop)), end && hops.length ? distance(hops[hops.length - 1], end) : 999)
      : 999;
  const showHopLabels = !compact && hopGap >= 40;
  const occupied: Box[] = [];
  const hopLabels: Array<MapLabel | null> = hops.map(() => null);

  if (showHopLabels) {
    hops.forEach((hop, index) => {
      const above = index % 2 === 0;
      const text = `mix layer ${index + 1}`;
      const label = place(
        text,
        font,
        width,
        height,
        [
          { text, x: hop.x, y: above ? hop.y - 12 : hop.y + 18, anchor: "middle" },
          { text, x: hop.x, y: above ? hop.y + 18 : hop.y - 12, anchor: "middle" },
          { text, x: hop.x, y: hop.y - 26, anchor: "middle" },
          { text, x: hop.x, y: hop.y + 30, anchor: "middle" },
        ],
        occupied,
      );
      hopLabels[index] = label;
      occupied.push(labelBox(label, font));
    });
  }

  const youText = compact ? "You" : `You (${input.originLabel})`;
  const exitText = compact ? `Exit (${input.exitCountry})` : `Exit gateway (${input.exitCountry})`;
  const close = Boolean(start && end && distance(start, end) < 90);

  const you = start
    ? place(
        youText,
        font,
        width,
        height,
        close
          ? [
              { text: youText, x: start.x - 10, y: start.y - 12, anchor: "end" },
              { text: youText, x: start.x, y: start.y + 20, anchor: "middle" },
              { text: youText, x: start.x - 10, y: start.y + 18, anchor: "end" },
              { text: youText, x: start.x, y: start.y - 14, anchor: "middle" },
            ]
          : [
              { text: youText, x: start.x, y: start.y + 20, anchor: "middle" },
              { text: youText, x: start.x, y: start.y - 14, anchor: "middle" },
              { text: youText, x: start.x - 10, y: start.y + 4, anchor: "end" },
            ],
        occupied,
      )
    : null;
  if (you) occupied.push(labelBox(you, font));

  const exit = end
    ? place(
        exitText,
        font,
        width,
        height,
        close
          ? [
              { text: exitText, x: end.x + 10, y: end.y + 20, anchor: "start" },
              { text: exitText, x: end.x, y: end.y - 16, anchor: "middle" },
              { text: exitText, x: end.x + 10, y: end.y - 12, anchor: "start" },
              { text: exitText, x: end.x, y: end.y + 22, anchor: "middle" },
            ]
          : [
              { text: exitText, x: end.x, y: end.y - 16, anchor: "middle" },
              { text: exitText, x: end.x + 10, y: end.y - 12, anchor: "start" },
              { text: exitText, x: end.x - 10, y: end.y - 12, anchor: "end" },
              { text: exitText, x: end.x, y: end.y + 22, anchor: "middle" },
            ],
        occupied,
      )
    : null;
  if (exit) occupied.push(labelBox(exit, font));

  let rpc: MapLabelLayout["rpc"] = null;
  if (end) {
    const offsets = [
      { dx: 52, dy: 34 },
      { dx: -52, dy: 34 },
      { dx: 52, dy: -34 },
      { dx: -52, dy: -34 },
      { dx: 0, dy: 48 },
      { dx: 64, dy: 8 },
      { dx: -64, dy: 8 },
    ];
    for (const offset of offsets) {
      const x = clamp(end.x + offset.dx, 22, width - 22);
      const y = clamp(end.y + offset.dy, 22, height - 22);
      const anchor = x >= end.x ? "start" : "end";
      const label: MapLabel = {
        text: "BSC RPC",
        x: x + (anchor === "start" ? 12 : -12),
        y: y + 4,
        anchor,
      };
      const box = labelBox(label, font);
      const marker: Box = { left: x - 8, top: y - 8, right: x + 8, bottom: y + 8 };
      if (inside(box, width, height) && occupied.every((other) => !overlaps(box, other) && !overlaps(marker, other))) {
        rpc = { x, y, label };
        break;
      }
    }
    if (!rpc) {
      const x = clamp(end.x + 52, 22, width - 22);
      const y = clamp(end.y + 36, 22, height - 22);
      rpc = { x, y, label: { text: "BSC RPC", x: x + 12, y: y + 4, anchor: "start" } };
    }
  }

  return { showHopLabels, hops: hopLabels, you, exit, rpc };
}
