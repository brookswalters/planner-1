"use client";
import { useRef, useState } from "react";
import { addDaysISO, dayLabel, money, shortDay, type Row } from "@/lib/money";

const W = 380;
const H = 180;
const L = 14;
const R = 14;
const T = 26;
const B = 24;
const DAY = 864e5;
const t = (s: string) => Date.parse(s + "T00:00:00Z");

/**
 * Checking over time as steps (it only moves when something clears), the cushion as a dashed line,
 * and the low point marked. Hover or touch to read any day. Same picture as the Money Forecast app.
 */
export function ForecastChart({ start, asOf, cushion, rows }: { start: number; asOf: string; cushion: number; rows: Row[] }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<{ x: number; date: string; bal: number } | null>(null);

  const t0 = t(asOf);
  const last = rows.length ? t(rows[rows.length - 1].on_date) : t0;
  const t1 = Math.max(last, t0 + 14 * DAY) + 2 * DAY;
  const bals = [start, ...rows.map((r) => r.bal)];
  let lo = Math.min(...bals, cushion);
  let hi = Math.max(...bals);
  if (hi === lo) hi = lo + 100;
  const pad = (hi - lo) * 0.1;
  lo -= pad;
  hi += pad;
  const x = (v: number) => L + ((v - t0) / (t1 - t0)) * (W - L - R);
  const y = (b: number) => T + ((hi - b) / (hi - lo)) * (H - T - B);

  let d = `M${x(t0).toFixed(1)},${y(start).toFixed(1)}`;
  for (const r of rows) d += ` H${x(t(r.on_date)).toFixed(1)} V${y(r.bal).toFixed(1)}`;
  d += ` H${(W - R).toFixed(1)}`;
  const area = `${d} V${H - B} H${x(t0).toFixed(1)} Z`;

  let low = { bal: start, date: asOf };
  for (const r of rows) if (r.bal < low.bal) low = { bal: r.bal, date: r.on_date };
  const lx = x(t(low.date));
  const ly = y(low.bal);
  const cy = y(cushion);
  const below = low.bal < cushion;
  const anchor = lx > W * 0.62 ? "end" : "start";

  const ticks: { x: number; label: string }[] = [];
  const s = new Date(t0);
  for (let m = Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + 1, 1); m < t1; ) {
    const md = new Date(m);
    ticks.push({ x: x(m), label: md.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }) });
    m = Date.UTC(md.getUTCFullYear(), md.getUTCMonth() + 1, 1);
  }

  /** Balance at the end of a given day. */
  const balOn = (date: string) => {
    let b = start;
    for (const r of rows) if (r.on_date <= date) b = r.bal;
    return b;
  };
  const onMove = (e: React.PointerEvent) => {
    const svg = svgRef.current;
    if (!svg) return;
    const box = svg.getBoundingClientRect();
    const vx = ((e.clientX - box.left) / box.width) * W;
    const ms = t0 + ((Math.min(Math.max(vx, L), W - R) - L) / (W - L - R)) * (t1 - t0);
    const date = addDaysISO(asOf, Math.round((ms - t0) / DAY));
    setHover({ x: x(t(date)), date, bal: balOn(date) });
  };

  const cushionRight = lx < (L + W - R) / 2;
  const under = Math.min(ly + 16, H - B - 4);
  const lowY = Math.abs(under - 4 - cy) < 12 ? Math.min(ly, cy) - 4 : under;
  return (
    <div className="relative">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full touch-pan-y"
        role="img"
        aria-label={`Checking balance forecast. Lowest ${money(low.bal)} on ${dayLabel(low.date)}; cushion ${money(cushion)}.`}
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {/* Keep the low label and the cushion label apart: the cushion label sits on the side away from the low point,
            and the low label goes above its point when below it would land on the cushion line. */}
        <path d={area} className="fill-stone-900/[.06] dark:fill-white/[.06]" />
        <line x1={L} x2={W - R} y1={cy} y2={cy} className="stroke-red-600 dark:stroke-red-400" strokeDasharray="4 4" strokeWidth={1} />
        <text x={cushionRight ? W - R : L + 2} y={cy - 5} fontSize={10.5} textAnchor={cushionRight ? "end" : "start"} className="fill-red-700 dark:fill-red-400">
          Cushion {money(cushion, { cents: false })}
        </text>
        <path d={d} fill="none" className="stroke-stone-900 dark:stroke-stone-100" strokeWidth={2} strokeLinejoin="round" />
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} className="stroke-stone-300 dark:stroke-stone-700" />
        {ticks.map((k) => (
          <g key={k.label + k.x}>
            <line x1={k.x} x2={k.x} y1={H - B} y2={H - B + 4} className="stroke-stone-400" />
            <text x={k.x + 3} y={H - 6} fontSize={10.5} className="fill-stone-500">
              {k.label}
            </text>
          </g>
        ))}
        <circle cx={x(t0)} cy={y(start)} r={3.5} className="fill-stone-900 dark:fill-stone-100" />
        <circle
          cx={lx}
          cy={ly}
          r={5}
          strokeWidth={2}
          className={below ? "fill-red-600 stroke-red-600" : "fill-white stroke-stone-900 dark:fill-stone-900 dark:stroke-stone-100"}
        />
        <text
          x={anchor === "end" ? lx - 8 : lx + 8}
          y={lowY}
          fontSize={11.5}
          fontWeight={600}
          textAnchor={anchor}
          className={below ? "fill-red-700 dark:fill-red-400" : "fill-stone-900 dark:fill-stone-100"}
        >
          Low {money(low.bal)}, {shortDay(low.date)}
        </text>
        {hover && (
          <g pointerEvents="none">
            <line x1={hover.x} x2={hover.x} y1={T - 8} y2={H - B} className="stroke-stone-400" strokeWidth={1} />
            <circle cx={hover.x} cy={y(hover.bal)} r={4} className="fill-stone-900 stroke-white dark:fill-stone-100 dark:stroke-stone-900" strokeWidth={2} />
          </g>
        )}
      </svg>
      {hover && (
        <div
          className="pointer-events-none absolute top-0 rounded-lg bg-stone-900 px-2 py-1 text-xs text-white shadow dark:bg-white dark:text-stone-900"
          style={{ left: `${(hover.x / W) * 100}%`, transform: `translateX(${hover.x > W / 2 ? "-105%" : "5%"})` }}
          role="status"
        >
          <span className="font-semibold">{money(hover.bal)}</span> · {dayLabel(hover.date)}
        </div>
      )}
    </div>
  );
}
