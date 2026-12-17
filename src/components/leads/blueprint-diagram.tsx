"use client";

import type { BlueprintStatus, Transition } from "@/lib/lead-blueprint-core";

const NODE_W = 124;
const NODE_H = 44;
const COL = 168;
const MAIN_Y = 150;
const LOST_Y = 330;
const PAD_X = 24;

/**
 * A journey drawn like Zoho's Blueprint: the stages left to right (Lost
 * below), each move an arrow with its name on a pill. Clicking a pill picks
 * that move for editing.
 */
export function BlueprintDiagram({
  stages,
  transitions,
  selectedId,
  onSelect,
}: {
  stages: { value: BlueprintStatus; label: string }[];
  transitions: Transition[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const main = stages.filter((s) => s.value !== "LOST");
  const hasLost = stages.some((s) => s.value === "LOST");
  const width = PAD_X * 2 + (main.length - 1) * COL + NODE_W;
  const height = hasLost ? LOST_Y + NODE_H + 30 : MAIN_Y + NODE_H + 110;

  const pos = new Map<string, { x: number; y: number; i: number }>();
  main.forEach((s, i) => pos.set(s.value, { x: PAD_X + i * COL + NODE_W / 2, y: MAIN_Y + NODE_H / 2, i }));
  if (hasLost) pos.set("LOST", { x: width / 2, y: LOST_Y + NODE_H / 2, i: -1 });

  // Moves sharing the same pair of stages in a direction get fanned out.
  const lostIn = transitions.filter((t) => t.to === "LOST");

  function edge(t: Transition) {
    const a = pos.get(t.from);
    const b = pos.get(t.to);
    if (!a || !b) return null;
    let d: string;
    let lx: number;
    let ly: number;
    if (t.to === "LOST") {
      const k = lostIn.indexOf(t);
      const sx = a.x;
      const sy = a.y + NODE_H / 2;
      const ex = b.x - 40 + (80 * (k + 0.5)) / Math.max(lostIn.length, 1);
      const ey = b.y - NODE_H / 2;
      d = `M ${sx} ${sy} L ${ex} ${ey}`;
      lx = sx + (ex - sx) * 0.38;
      ly = sy + (ey - sy) * 0.38;
    } else if (t.from === "LOST") {
      const sx = b.x;
      const ex = b.x;
      const sy = a.y;
      const cx = a.x + (b.x - a.x) / 2 + (b.x < a.x ? -60 : 60);
      d = `M ${a.x + (b.x < a.x ? -NODE_W / 2 : NODE_W / 2)} ${sy} Q ${cx} ${sy} ${ex} ${b.y + NODE_H / 2}`;
      lx = (a.x + cx + sx) / 3;
      ly = sy - 10;
    } else {
      const diff = b.i - a.i;
      if (diff === 1) {
        d = `M ${a.x + NODE_W / 2} ${a.y} L ${b.x - NODE_W / 2} ${b.y}`;
        lx = (a.x + b.x) / 2;
        ly = a.y;
      } else {
        // Skips arc above, backward moves arc below; longer jumps arc higher.
        const up = diff > 0;
        const lift = 34 + 22 * Math.abs(diff);
        const cy = up ? a.y - NODE_H / 2 - lift * 1.6 : a.y + NODE_H / 2 + lift * 1.2;
        const sy = up ? a.y - NODE_H / 2 : a.y + NODE_H / 2;
        d = `M ${a.x} ${sy} Q ${(a.x + b.x) / 2} ${cy} ${b.x} ${sy}`;
        lx = (a.x + b.x) / 2;
        ly = (sy + cy) / 2;
      }
    }
    const selected = t.id === selectedId;
    const label = t.name.length > 22 ? `${t.name.slice(0, 21)}…` : t.name;
    const pillW = Math.max(56, label.length * 6.4 + 18);
    return (
      <g key={t.id} className="cursor-pointer" onClick={() => onSelect(t.id)}>
        <path d={d} fill="none" strokeWidth={selected ? 2.5 : 1.5} markerEnd="url(#bp-arrow)" className={selected ? "stroke-primary" : "stroke-muted-foreground/60"} />
        <rect
          x={lx - pillW / 2}
          y={ly - 11}
          width={pillW}
          height={22}
          rx={11}
          className={selected ? "fill-primary stroke-primary" : "fill-background stroke-border"}
          strokeWidth={1}
        />
        <text x={lx} y={ly + 4} textAnchor="middle" fontSize={11} className={selected ? "fill-primary-foreground" : "fill-foreground"}>
          {label}
        </text>
        <title>{t.name}</title>
      </g>
    );
  }

  function node(s: { value: BlueprintStatus; label: string }) {
    const p = pos.get(s.value)!;
    const tone =
      s.value === "WON" ? "fill-emerald-500/15 stroke-emerald-500" : s.value === "LOST" ? "fill-destructive/10 stroke-destructive" : s.value === "NEW" ? "fill-teal-text/10 stroke-teal-text" : "fill-card stroke-border";
    return (
      <g key={s.value}>
        <rect x={p.x - NODE_W / 2} y={p.y - NODE_H / 2} width={NODE_W} height={NODE_H} rx={10} className={tone} strokeWidth={1.5} />
        <text x={p.x} y={p.y + 4} textAnchor="middle" fontSize={13} fontWeight={600} className="fill-foreground">
          {s.label}
        </text>
      </g>
    );
  }

  return (
    <div className="overflow-x-auto rounded-md border border-border bg-accent/20">
      <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label="Blueprint journey">
        <defs>
          <marker id="bp-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" className="fill-muted-foreground" />
          </marker>
        </defs>
        {transitions.map(edge)}
        {stages.map(node)}
      </svg>
    </div>
  );
}
