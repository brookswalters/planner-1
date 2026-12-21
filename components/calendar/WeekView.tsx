"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AREA_META } from "@/lib/areas";
import { dayLoad, hoursLabel, loadLevel, type CalItem } from "@/lib/calendar";
import { formatClock } from "@/lib/time";

const START = 6 * 60;
const END = 23 * 60;
const HOUR = 48;
const SNAP = 15;
const LABEL_W = 44;
const px = (m: number) => ((Math.min(Math.max(m, START), END) - START) / 60) * HOUR;

type Drag = {
  taskId: string;
  title: string;
  /** Where in the block it was picked up, in minutes from its top, so it lands where it looks like it will. */
  grab: number;
  x0: number;
  y0: number;
  moved: boolean;
  day: string | null;
  min: number | null;
};

/** Side-by-side lanes for overlapping blocks on one day. */
function lanes(items: CalItem[]) {
  const out = new Map<string, { lane: number; lanes: number }>();
  let cluster: { it: CalItem; lane: number }[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const n = Math.max(1, ...cluster.map((c) => c.lane + 1));
    for (const c of cluster) out.set(c.it.key, { lane: c.lane, lanes: n });
    cluster = [];
  };
  for (const it of items) {
    const s = it.min!;
    const e = s + (it.dur ?? 30);
    if (s >= clusterEnd && cluster.length) flush();
    const ends: number[] = [];
    for (const c of cluster) ends[c.lane] = Math.max(ends[c.lane] ?? -1, c.it.min! + (c.it.dur ?? 30));
    let lane = ends.findIndex((x) => x <= s);
    if (lane === -1) lane = ends.length;
    cluster.push({ it, lane });
    clusterEnd = Math.max(clusterEnd, e);
  }
  if (cluster.length) flush();
  return out;
}

export const loadBadge = (min: number) => {
  const level = loadLevel(min);
  if (level === "light") return null;
  return level === "packed"
    ? { text: "Packed", cls: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200" }
    : { text: "Busy", cls: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200" };
};

/**
 * Seven days side by side with an hour grid. Tap a block to open it; drag a task to another day or time
 * (drop it in the top row to keep it untimed).
 */
export function WeekView({
  days,
  items,
  today,
  selected,
  onSelect,
  onOpenTask,
  onOpenEvent,
  onMove,
}: {
  days: string[];
  items: Map<string, CalItem[]>;
  today: string;
  selected: string;
  onSelect: (d: string) => void;
  onOpenTask: (taskId: string) => void;
  onOpenEvent: (it: CalItem) => void;
  onMove: (taskId: string, day: string, min: number | null) => void;
}) {
  const topRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const xRef = useRef<HTMLDivElement>(null);
  const [allTop, setAllTop] = useState(false);

  // Open around the morning.
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = px(7 * 60);
  }, []);
  // Phones scroll sideways: keep the picked day in view.
  useEffect(() => {
    const el = xRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    const i = days.indexOf(selected);
    if (i < 0) return;
    const colW = (el.scrollWidth - LABEL_W) / 7;
    const left = LABEL_W + i * colW;
    if (left < el.scrollLeft + LABEL_W || left + colW > el.scrollLeft + el.clientWidth) el.scrollTo({ left: Math.max(0, left - LABEL_W - colW / 2) });
  }, [selected, days]);

  const perDay = useMemo(
    () =>
      days.map((d) => {
        const list = items.get(d) ?? [];
        const timed = list.filter((it) => it.min != null && (it.kind === "event" || it.kind === "task"));
        const top = list.filter((it) => !timed.includes(it));
        return { d, list, timed, top, lanes: lanes(timed), load: dayLoad(list) };
      }),
    [days, items],
  );

  /** Which day and time the pointer is over (null minutes = the untimed row). */
  const spot = (x: number, y: number, grab = 0): { day: string | null; min: number | null } => {
    const grid = gridRef.current?.getBoundingClientRect();
    const top = topRef.current?.getBoundingClientRect();
    if (!grid || !top) return { day: null, min: null };
    const colW = grid.width / 7;
    const i = Math.floor((x - grid.left) / colW);
    const day = i >= 0 && i < 7 ? days[i] : null;
    if (y < grid.top || (y >= top.top && y <= top.bottom)) return { day, min: null };
    const min = Math.round((START + ((y - grid.top) / HOUR) * 60 - grab) / SNAP) * SNAP;
    return { day, min: Math.min(Math.max(min, START), END - SNAP) };
  };

  const startDrag = (e: React.PointerEvent, it: CalItem) => {
    if (!it.taskId || it.done) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const top = (e.currentTarget as HTMLElement).getBoundingClientRect().top;
    const grab = it.min != null ? ((e.clientY - top) / HOUR) * 60 : 0;
    setDrag({ taskId: it.taskId, title: it.title, grab, x0: e.clientX, y0: e.clientY, moved: false, day: null, min: null });
  };
  const moveDrag = (e: React.PointerEvent) => {
    if (!drag) return;
    const moved = drag.moved || Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 6;
    if (!moved) return;
    const s = spot(e.clientX, e.clientY, drag.grab);
    setDrag({ ...drag, moved, day: s.day, min: s.min });
  };
  const endDrag = (it: CalItem) => {
    const d = drag;
    setDrag(null);
    if (!d) return;
    if (!d.moved) return onOpenTask(it.taskId!);
    if (d.day && (d.day !== it.day || d.min !== it.min)) onMove(d.taskId, d.day, d.min);
  };

  const block = (it: CalItem) => {
    const isTask = it.kind === "task";
    const color = isTask
      ? AREA_META[it.area ?? "personal"].block
      : "border-stone-300 bg-stone-200 text-stone-800 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200";
    return `${color} ${it.done ? "opacity-50 line-through" : ""}`;
  };

  return (
    <div className="card min-w-0 overflow-hidden p-0" aria-label="Week" role="region">
      <div ref={xRef} className="overflow-x-auto">
        <div className="min-w-[44rem]">
          {/* Day headers */}
          <div className="grid border-b border-stone-100 dark:border-stone-800" style={{ gridTemplateColumns: `${LABEL_W}px repeat(7, minmax(0, 1fr))` }}>
            <div />
            {perDay.map(({ d, load }) => {
              const badge = loadBadge(load);
              const sel = d === selected;
              return (
                <button
                  key={d}
                  onClick={() => onSelect(d)}
                  aria-pressed={sel}
                  aria-label={`${new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" })}${load ? `, ${hoursLabel(load)} planned` : ""}${badge ? `, ${badge.text.toLowerCase()}` : ""}`}
                  className={`flex min-h-14 flex-col items-center justify-center gap-0.5 border-l border-stone-100 py-1 text-sm dark:border-stone-800 ${sel ? "bg-amber-50 dark:bg-amber-950/30" : ""}`}
                >
                  <span className="text-xs uppercase tracking-wide text-stone-500">
                    {new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short" })}
                  </span>
                  <span className={`tnum flex h-7 min-w-7 items-center justify-center rounded-full px-1 ${d === today ? "bg-green-700 font-semibold text-white" : ""}`}>
                    {Number(d.slice(8))}
                  </span>
                  {badge ? (
                    <span className={`rounded px-1 text-[11px] font-medium ${badge.cls}`}>
                      {badge.text} · {hoursLabel(load)}
                    </span>
                  ) : load ? (
                    <span className="tnum text-[11px] text-stone-400">{hoursLabel(load)}</span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* All-day things and untimed tasks */}
          <div
            ref={topRef}
            className="grid border-b border-stone-200 dark:border-stone-700"
            style={{ gridTemplateColumns: `${LABEL_W}px repeat(7, minmax(0, 1fr))` }}
          >
            <div className="flex items-start justify-end pr-1 pt-1.5 text-[11px] text-stone-400">all day</div>
            {perDay.map(({ d, top }) => (
              <ul
                key={d}
                className={`min-h-10 space-y-0.5 border-l border-stone-100 p-0.5 dark:border-stone-800 ${drag?.moved && drag.day === d && drag.min == null ? "bg-green-50 ring-2 ring-inset ring-green-600 dark:bg-green-950/30" : ""}`}
              >
                {(allTop ? top : top.slice(0, 4)).map((it) => (
                  <li key={it.key}>
                    {it.taskId ? (
                      <button
                        className={`w-full truncate rounded px-1 py-1 text-left text-xs ${AREA_META[it.area ?? "personal"].chip} ${it.kind === "due" ? "ring-1 ring-inset ring-red-400" : ""} ${it.done ? "line-through opacity-50" : ""} ${it.kind === "task" && !it.done ? "cursor-grab" : ""} ${drag?.moved && drag.taskId === it.taskId ? "opacity-40" : ""}`}
                        style={it.kind === "task" && !it.done ? { touchAction: "none" } : undefined}
                        title={it.title}
                        onPointerDown={it.kind === "task" ? (e) => startDrag(e, it) : undefined}
                        onPointerMove={moveDrag}
                        onPointerUp={it.kind === "task" ? () => endDrag(it) : undefined}
                        onPointerCancel={() => setDrag(null)}
                        onClick={it.kind === "task" ? undefined : () => onOpenTask(it.taskId!)}
                        onKeyDown={(e) => it.kind === "task" && (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpenTask(it.taskId!))}
                      >
                        {it.title}
                      </button>
                    ) : it.kind === "event" && it.eventId ? (
                      <button className="w-full truncate rounded bg-stone-200 px-1 py-1 text-left text-xs text-stone-800 dark:bg-stone-700 dark:text-stone-100" onClick={() => onOpenEvent(it)} title={it.title}>
                        {it.title}
                      </button>
                    ) : (
                      <AllDayChip href={it.href} title={it.title} className={`block truncate rounded px-1 py-1 text-xs ${it.kind === "trip" ? "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200" : it.kind === "date" ? "bg-pink-100 text-pink-900 dark:bg-pink-950 dark:text-pink-200" : it.kind === "money" ? "bg-teal-100 text-teal-900 dark:bg-teal-950 dark:text-teal-200" : it.kind === "renew" ? "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200" : "bg-stone-200 text-stone-800 dark:bg-stone-700 dark:text-stone-100"}`} />
                    )}
                  </li>
                ))}
                {top.length > 4 && (
                  <li>
                    <button className="w-full rounded px-1 py-1 text-left text-xs text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800" onClick={() => setAllTop(!allTop)}>
                      {allTop ? "Show fewer" : `+${top.length - 4} more`}
                    </button>
                  </li>
                )}
              </ul>
            ))}
          </div>

          {/* Hour grid */}
          <div ref={scrollRef} className="max-h-[60vh] overflow-y-auto overscroll-contain" data-testid="week-scroll">
            <div className="relative" style={{ height: px(END) + 8 }}>
              {Array.from({ length: (END - START) / 60 + 1 }, (_, i) => {
                const m = START + i * 60;
                return (
                  <div key={m} className="pointer-events-none absolute inset-x-0 flex items-start" style={{ top: px(m) + 4 }}>
                    <span className="tnum -mt-2 pr-1.5 text-right text-[11px] text-stone-400" style={{ width: LABEL_W }}>
                      {formatClock(m)}
                    </span>
                    <span className="flex-1 border-t border-stone-100 dark:border-stone-800" />
                  </div>
                );
              })}
              <div ref={gridRef} className="absolute inset-y-1 right-0 grid grid-cols-7" style={{ left: LABEL_W }}>
                {perDay.map(({ d, timed, lanes: ln }) => (
                  <div key={d} className={`relative border-l border-stone-100 dark:border-stone-800 ${d === today ? "bg-green-50/40 dark:bg-green-950/10" : ""}`}>
                    {timed.map((it) => {
                      const pos = ln.get(it.key) ?? { lane: 0, lanes: 1 };
                      const dur = it.dur ?? 30;
                      const end = it.min! + dur;
                      if (end <= START || it.min! >= END) return null;
                      const top = px(it.min!);
                      const h = Math.max(px(end) - top, 22);
                      const style: React.CSSProperties = {
                        top,
                        height: h,
                        left: `calc(${(pos.lane / pos.lanes) * 100}% + 1px)`,
                        width: `calc(${100 / pos.lanes}% - 2px)`,
                      };
                      const label = `${it.title}, ${formatClock(it.min!)}–${formatClock(end)}`;
                      const inner = (
                        <>
                          <div className="truncate font-medium">{it.title}</div>
                          {h >= 36 && <div className="tnum truncate opacity-80">{formatClock(it.min!)}</div>}
                        </>
                      );
                      const cls = `absolute overflow-hidden rounded-md border px-1 text-left text-[11px] leading-tight ${block(it)}`;
                      if (it.taskId)
                        return (
                          <button
                            key={it.key}
                            style={{ ...style, touchAction: it.done ? undefined : "none", zIndex: 10 }}
                            className={`${cls} ${it.done ? "" : "cursor-grab"} ${drag?.moved && drag.taskId === it.taskId ? "opacity-40" : ""}`}
                            aria-label={label}
                            onPointerDown={(e) => startDrag(e, it)}
                            onPointerMove={moveDrag}
                            onPointerUp={() => (it.done ? onOpenTask(it.taskId!) : endDrag(it))}
                            onPointerCancel={() => setDrag(null)}
                            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpenTask(it.taskId!))}
                          >
                            {inner}
                          </button>
                        );
                      return it.kind === "event" && it.eventId ? (
                        <button key={it.key} style={style} className={`${cls} hover:border-stone-400`} aria-label={label} onClick={() => onOpenEvent(it)}>
                          {inner}
                        </button>
                      ) : (
                        <div key={it.key} style={style} className={cls} title={label}>
                          {inner}
                        </div>
                      );
                    })}
                    {drag?.moved && drag.day === d && drag.min != null && (
                      <div
                        className="pointer-events-none absolute inset-x-0.5 z-20 rounded-md border-2 border-dashed border-green-700 bg-green-100/80 px-1 text-[11px] leading-tight text-green-950 dark:bg-green-900/60 dark:text-green-50"
                        style={{ top: px(drag.min), height: Math.max(px(drag.min + 30) - px(drag.min), 22) }}
                        aria-hidden
                      >
                        <span className="tnum font-semibold">{formatClock(drag.min)}</span> {drag.title}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      <p className="border-t border-stone-100 px-3 py-2 text-xs text-stone-500 dark:border-stone-800">
        Drag a task to another day or time; drop it in the top row to make it untimed. Tap anything to open it.
      </p>
    </div>
  );
}

/** An all-day trip, date, bill or due date: a link to where it came from when there is one. */
function AllDayChip({ href, title, className }: { href?: string; title: string; className: string }) {
  return href ? (
    <Link href={href} className={`block ${className}`} title={title}>
      {title}
    </Link>
  ) : (
    <div className={className} title={title}>
      {title}
    </div>
  );
}
