"use client";
import { MeetingSheet } from "@/components/calendar/MeetingSheet";
import { EventInfoSheet } from "@/components/calendar/EventInfoSheet";
import { useMeetingTags } from "@/components/calendar/useMeetingTags";
import { ScreenshotImportButton } from "@/components/calendar/ScreenshotImport";
import { useEffect, useMemo, useRef, useState } from "react";
import { Sheet } from "@/components/Sheet";
import { useData } from "@/components/DataProvider";
import { AREA_META } from "@/lib/areas";
import { seriesOfEvent } from "@/lib/event-series";
import { ctDateOf, ctMinutesOf, ctToISO, formatClock, todayCT } from "@/lib/time";
import type { CalEvent, Task } from "@/lib/types";

export const DAY_START = 6 * 60;
export const DAY_END = 22 * 60;
const SNAP = 15;

export type DayItem =
  | { kind: "event"; id: string; title: string; start: number; end: number }
  | { kind: "task"; id: string; title: string; start: number; end: number; task: Task };

export function useNowMinutes() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(ctMinutesOf(new Date()));
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** Timed tasks + calendar events for today as minute ranges. */
export function useDayItems(): DayItem[] {
  const { tasks, events, today } = useData();
  return useMemo(() => {
    const items: DayItem[] = [];
    for (const e of events) {
      if (e.all_day || !e.start_at || !e.end_at) continue;
      const start = ctDateOf(e.start_at) === today ? ctMinutesOf(e.start_at) : 0;
      const end = ctDateOf(e.end_at) === today ? ctMinutesOf(e.end_at) : 24 * 60;
      items.push({ kind: "event", id: e.id, title: e.title ?? "Busy", start, end: Math.max(end, start + 15) });
    }
    for (const t of tasks) {
      if (!t.start_at || t.status === "dropped") continue;
      const start = ctMinutesOf(t.start_at);
      items.push({ kind: "task", id: t.id, title: t.title, start, end: start + Math.max(t.duration_min ?? 30, 15), task: t });
    }
    return items.sort((a, b) => a.start - b.start || b.end - a.end);
  }, [tasks, events, today]);
}

/** Side-by-side lanes for overlapping blocks. */
function layout(items: DayItem[]) {
  const out = new Map<string, { lane: number; lanes: number }>();
  let cluster: { item: DayItem; lane: number }[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const lanes = Math.max(1, ...cluster.map((c) => c.lane + 1));
    for (const c of cluster) out.set(c.item.kind + c.item.id, { lane: c.lane, lanes });
    cluster = [];
  };
  for (const item of items) {
    if (item.start >= clusterEnd && cluster.length) flush();
    const laneEnds: number[] = [];
    for (const c of cluster) laneEnds[c.lane] = Math.max(laneEnds[c.lane] ?? -1, c.item.end);
    let lane = laneEnds.findIndex((end) => end <= item.start);
    if (lane === -1) lane = laneEnds.length;
    cluster.push({ item, lane });
    clusterEnd = Math.max(clusterEnd, item.end);
  }
  if (cluster.length) flush();
  return out;
}

export function Timeline({ onOpen, hourPx = 60 }: { onOpen: (t: Task) => void; hourPx?: number }) {
  const { tasks, today, updateTask, events } = useData();
  const items = useDayItems();
  const lanes = useMemo(() => layout(items), [items]);
  const now = useNowMinutes();
  const [drag, setDrag] = useState<{ id: string; startY: number; orig: number; minutes: number; moved: boolean } | null>(null);
  const [slot, setSlot] = useState<number | null>(null);
  const [meeting, setMeeting] = useState<{ seriesId: string; day: string } | null>(null);
  const [info, setInfo] = useState<CalEvent | null>(null);
  // The "Meeting soon" push opens /today#meeting=<event id>: show that meeting's sheet (with its prep).
  const [prepId, setPrepId] = useState<string | null>(null);
  useEffect(() => {
    const go = () => {
      const m = /^#meeting=(.+)$/.exec(window.location.hash);
      if (m) setPrepId(decodeURIComponent(m[1]));
    };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, []);
  const clearPrep = () => {
    if (!prepId) return;
    setPrepId(null);
    history.replaceState(null, "", window.location.pathname + window.location.search);
  };
  const prep = prepId ? (events.find((e) => e.id === prepId) ?? null) : null;
  const prepSeries = prep ? seriesOfEvent(prep.id) : null;
  const shownMeeting = meeting ?? prepSeries;
  const shownInfo = info ?? (prep && !prepSeries ? prep : null);
  const { tagOf } = useMeetingTags();
  // A repeating meeting opens its own sheet; one from a calendar feed opens the tag sheet.
  const openEvent = (e: CalEvent) => {
    const ser = seriesOfEvent(e.id);
    if (ser) setMeeting(ser);
    else setInfo(e);
  };
  const gridRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  // Compact (default): a window of a few hours that opens at "now". Whole day: every hour at once.
  const [whole, setWhole] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setWhole(localStorage.getItem("lifehub:timeline-whole") === "1"), 0);
    return () => clearTimeout(t);
  }, []);
  const toggleWhole = () => {
    localStorage.setItem("lifehub:timeline-whole", whole ? "0" : "1");
    setWhole(!whole);
  };

  const pxPerMin = hourPx / 60;
  const height = ((DAY_END - DAY_START) / 60) * hourPx;
  const y = (m: number) => (Math.min(Math.max(m, DAY_START), DAY_END) - DAY_START) * pxPerMin;
  const isToday = today === todayCT();
  const unscheduled = tasks.filter((t) => !t.start_at && t.status !== "done");
  const allDay = events.filter((e) => e.all_day);

  // Open the compact window an hour before now (or before the first thing on the day).
  const anchor = isToday && now !== null ? now - 60 : (items[0]?.start ?? 8 * 60) - 30;
  const anchored = useRef(false);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || whole || anchored.current || (isToday && now === null)) return;
    anchored.current = true;
    el.scrollTop = Math.max(0, (Math.min(Math.max(anchor, DAY_START), DAY_END) - DAY_START) * pxPerMin);
  }, [anchor, whole, isToday, now, pxPerMin]);
  useEffect(() => {
    anchored.current = false;
  }, [whole]);

  const onGridClick = (e: React.MouseEvent) => {
    if (e.target !== gridRef.current) return; // only empty space
    const rect = gridRef.current.getBoundingClientRect();
    const mins = DAY_START + Math.floor((e.clientY - rect.top) / pxPerMin / 30) * 30;
    setSlot(Math.min(Math.max(mins, DAY_START), DAY_END - 30));
  };

  return (
    <section className="card p-3" aria-label="Timeline">
      <div className="mb-2 flex items-baseline justify-between px-1">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Timeline</h2>
        <span className="flex items-center gap-2 text-xs text-stone-400">
          <span className="hidden sm:inline">Tap an empty slot to schedule · drag to move</span>
          <ScreenshotImportButton
            className="min-h-10 rounded-lg px-2 text-xs font-medium text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
            label="📷 Add meetings"
          />
          <button
            className="min-h-10 rounded-lg px-2 text-xs font-medium text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
            onClick={toggleWhole}
            aria-pressed={whole}
          >
            {whole ? "Compact" : "Whole day"}
          </button>
        </span>
      </div>
      {allDay.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1 pl-12">
          {allDay.map((e) => {
            const tag = tagOf(e.title);
            return (
              <button key={e.id} className="flex items-center gap-1 rounded-md bg-stone-200 px-2 py-1 text-xs text-stone-700 dark:bg-stone-800 dark:text-stone-300" onClick={() => openEvent(e)}>
                {tag && <span className={`h-2 w-2 rounded-full ${AREA_META[tag.area].dot}`} aria-hidden />}
                {e.title}
              </button>
            );
          })}
        </div>
      )}
      <div
        ref={scrollRef}
        className={whole ? "" : "max-h-[19rem] overflow-y-auto overscroll-contain lg:max-h-[28rem]"}
        style={
          whole
            ? undefined
            : { maskImage: "linear-gradient(to bottom, transparent 0, black 12px, black calc(100% - 12px), transparent 100%)" }
        }
        data-testid="timeline-window"
      >
        <div className="relative" style={{ height, marginTop: 8, marginBottom: 8 }}>
          {/* hour lines */}
          {Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, i) => {
            const m = DAY_START + i * 60;
            return (
              <div key={m} className="pointer-events-none absolute inset-x-0 flex items-start" style={{ top: y(m) }}>
                <span className="tnum -mt-2 w-11 pr-2 text-right text-xs text-stone-400">{formatClock(m)}</span>
                <span className="flex-1 border-t border-stone-200 dark:border-stone-800" />
              </div>
            );
          })}

          <div ref={gridRef} className="absolute inset-y-0 left-12 right-0 cursor-pointer" onClick={onGridClick}>
            {items.map((it) => {
              const pos = lanes.get(it.kind + it.id) ?? { lane: 0, lanes: 1 };
              const dragging = drag?.id === it.id && it.kind === "task";
              const start = dragging ? drag.minutes : it.start;
              const dur = it.end - it.start;
              if (start + dur <= DAY_START || start >= DAY_END) return null;
              const top = y(start);
              const h = Math.max(y(start + dur) - top, 26);
              const short = h < 40;
              const style = {
                top,
                height: h,
                left: `calc(${(pos.lane / pos.lanes) * 100}% + 2px)`,
                width: `calc(${100 / pos.lanes}% - 4px)`,
              };
              if (it.kind === "event") {
                const ev = events.find((e) => e.id === it.id);
                const tag = tagOf(it.title);
                const open = () => ev && openEvent(ev);
                return (
                  <div
                    key={"e" + it.id}
                    style={style}
                    role="button"
                    tabIndex={0}
                    aria-label={`${it.title}: open`}
                    onClick={(e) => {
                      e.stopPropagation();
                      open();
                    }}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && open()}
                    className={`absolute cursor-pointer overflow-hidden rounded-lg border border-stone-300 bg-stone-200 px-2 text-sm leading-tight hover:border-stone-400 ${short ? "flex items-center py-0" : "py-1"} text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300`}
                  >
                    <div className="flex items-center gap-1.5 truncate font-medium">
                      {tag && <span className={`h-2 w-2 shrink-0 rounded-full ${AREA_META[tag.area].dot}`} aria-label={AREA_META[tag.area].label} />}
                      <span className="truncate">{it.title}</span>
                    </div>
                    {!short && (
                      <div className="tnum truncate text-xs opacity-70">
                        {formatClock(it.start)}–{formatClock(it.end)}
                        {tag ? ` · ${tag.project ?? AREA_META[tag.area].label}` : ""}
                      </div>
                    )}
                  </div>
                );
              }
              const t = it.task;
              const done = t.status === "done";
              return (
                <div
                  key={"t" + it.id}
                  style={{ ...style, touchAction: "none", zIndex: dragging ? 20 : 10 }}
                  className={`absolute select-none overflow-hidden rounded-lg border px-2 text-sm leading-tight shadow-sm ${short ? "flex items-center py-0" : "py-1"} ${AREA_META[t.area].block} ${
                    done ? "opacity-50" : ""
                  } ${dragging ? "cursor-grabbing ring-2 ring-stone-900 dark:ring-white" : "cursor-grab"}`}
                  onPointerDown={(e) => {
                    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                    setDrag({ id: t.id, startY: e.clientY, orig: it.start, minutes: it.start, moved: false });
                  }}
                  onPointerMove={(e) => {
                    if (!drag || drag.id !== t.id) return;
                    const delta = (e.clientY - drag.startY) / pxPerMin;
                    const minutes = Math.min(Math.max(Math.round((drag.orig + delta) / SNAP) * SNAP, DAY_START), DAY_END - SNAP);
                    setDrag({ ...drag, minutes, moved: drag.moved || Math.abs(e.clientY - drag.startY) > 6 });
                  }}
                  onPointerUp={() => {
                    if (!drag || drag.id !== t.id) return;
                    const d = drag;
                    setDrag(null);
                    if (!d.moved) onOpen(t);
                    else if (d.minutes !== d.orig) updateTask(t.id, { start_at: ctToISO(today, d.minutes) });
                  }}
                  onPointerCancel={() => setDrag(null)}
                >
                  <div className={`truncate font-semibold ${done ? "line-through" : ""}`}>{t.title}</div>
                  {!short && (
                    <div className="tnum text-xs opacity-90">
                      {formatClock(start)}–{formatClock(start + dur)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {isToday && now !== null && now >= DAY_START && now <= DAY_END && (
            <div className="pointer-events-none absolute left-10 right-0 z-30 flex items-center" style={{ top: y(now) }}>
              <span className="-ml-1 h-2.5 w-2.5 rounded-full bg-red-500" />
              <span className="h-0.5 flex-1 bg-red-500" />
            </div>
          )}
        </div>
      </div>

      <Sheet open={slot !== null} onClose={() => setSlot(null)} title={slot !== null ? `Schedule at ${formatClock(slot)}` : ""}>
        {unscheduled.length === 0 ? (
          <p className="py-6 text-center text-stone-500">No unscheduled tasks.</p>
        ) : (
          <ul className="space-y-2">
            {unscheduled.map((t) => (
              <li key={t.id}>
                <button
                  className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-stone-200 px-3 text-left dark:border-stone-700"
                  onClick={() => {
                    if (slot !== null) updateTask(t.id, { start_at: ctToISO(today, slot) });
                    setSlot(null);
                  }}
                >
                  <span className={`h-2.5 w-2.5 rounded-full ${AREA_META[t.area].dot}`} />
                  <span className="flex-1">{t.title}</span>
                  {t.duration_min && <span className="tnum text-sm text-stone-500">{t.duration_min}m</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Sheet>
      {shownMeeting && (
        <MeetingSheet
          seriesId={shownMeeting.seriesId}
          day={shownMeeting.day}
          onClose={() => {
            setMeeting(null);
            clearPrep();
          }}
        />
      )}
      {shownInfo && (
        <EventInfoSheet
          event={{
            title: shownInfo.title ?? "Busy",
            day: today,
            when: shownInfo.all_day ? "all day" : shownInfo.start_at ? `${formatClock(ctMinutesOf(shownInfo.start_at))}${shownInfo.end_at ? `–${formatClock(ctMinutesOf(shownInfo.end_at))}` : ""}` : null,
          }}
          onClose={() => {
            setInfo(null);
            clearPrep();
          }}
        />
      )}
    </section>
  );
}
