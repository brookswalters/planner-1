// Work day (pure): your hours and lunch, the on-call and patching rotations, the open time between meetings,
// and a day plan that fits tasks into it. Times are minutes after midnight, Chicago.

import { addDays, daysBetween, weekdayIndex } from "@/lib/time";
import type { Task } from "@/lib/types";

export type WorkSchedule = {
  work_start: string; // "08:00" or "08:00:00"
  work_end: string;
  lunch_at: string | null;
  lunch_min: number;
  oncall_every_weeks: number;
  oncall_next: string | null; // the Monday a coming on-call week starts
  oncall_start: string; // Monday handoff time
  /** Mondays of weeks you swapped away / picked up. */
  oncall_skip?: string[];
  oncall_extra?: string[];
  patch_every_months: number;
  patch_nth: number;
  patch_weekday: number; // 0 = Sunday
  patch_next: string | null;
  patch_start: string | null;
  patch_end: string | null;
  /** Exact patching days; when any are set they're used instead of the rule. */
  patch_dates: string[];
};

export const DEFAULT_SCHEDULE: WorkSchedule = {
  work_start: "08:00",
  work_end: "16:00",
  lunch_at: "12:00",
  lunch_min: 30,
  oncall_every_weeks: 3,
  oncall_next: null,
  oncall_start: "13:00",
  patch_every_months: 3,
  patch_nth: 3,
  patch_weekday: 0,
  patch_next: null,
  patch_start: null,
  patch_end: null,
  patch_dates: [],
};

/** "08:30:00" → 510 */
export const mins = (t: string | null | undefined) => {
  if (!t) return null;
  const [h, m] = t.split(":").map(Number);
  return h * 60 + (m || 0);
};
/** 510 → "8:30 AM" */
export const clock = (m: number) => {
  const h = Math.floor(m / 60) % 24;
  const mm = m % 60;
  return `${h % 12 || 12}${mm ? `:${String(mm).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
};

// ---- on-call ----------------------------------------------------------------------------------------

/** The Monday of the on-call week covering `day` (Monday through Sunday night), or null when off. */
type OnCallRule = Pick<WorkSchedule, "oncall_next" | "oncall_every_weeks" | "oncall_skip" | "oncall_extra">;

/** The Monday of a date's week. */
export const mondayOf = (day: string) => addDays(day, -weekdayIndex(day));

export function onCallWeekOf(s: OnCallRule, day: string): string | null {
  const monday = mondayOf(day);
  // Swaps win over the rotation: weeks picked up are on, weeks traded away are off.
  if (s.oncall_extra?.includes(monday)) return monday;
  if (s.oncall_skip?.includes(monday)) return null;
  if (!s.oncall_next) return null;
  const weeks = Math.round(daysBetween(s.oncall_next, monday) / 7);
  return ((weeks % s.oncall_every_weeks) + s.oncall_every_weeks) % s.oncall_every_weeks === 0 ? monday : null;
}

/** How a day sits in an on-call week: it starts (Monday, from the handoff time), you're on, it ends (Sunday), or off. */
export function onCallDay(s: WorkSchedule, day: string): "starts" | "on" | "ends" | null {
  if (!onCallWeekOf(s, day)) return null;
  const wd = weekdayIndex(day);
  return wd === 0 ? "starts" : wd === 6 ? "ends" : "on";
}

/** The next on-call week starting on or after `day`'s week (its Monday). */
export function nextOnCall(s: OnCallRule, day: string): string | null {
  if (!s.oncall_next && !s.oncall_extra?.length) return null;
  let monday = addDays(day, -weekdayIndex(day));
  for (let i = 0; i < 60; i++, monday = addDays(monday, 7)) if (onCallWeekOf(s, monday)) return monday;
  return null;
}

// ---- patching ---------------------------------------------------------------------------------------

/** The nth weekday of a month (YYYY-MM), e.g. the 3rd Sunday; the last one when the month has fewer. */
export function nthWeekday(ym: string, nth: number, weekday: number) {
  const first = `${ym}-01`;
  // weekdayIndex is Monday-first (0 = Monday); weekday here is Sunday-first (0 = Sunday).
  const firstSun0 = (weekdayIndex(first) + 1) % 7;
  let d = addDays(first, (weekday - firstSun0 + 7) % 7);
  for (let i = 1; i < nth; i++) {
    const next = addDays(d, 7);
    if (next.slice(0, 7) !== ym) break;
    d = next;
  }
  return d;
}

const addMonthsYM = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
};
const monthsBetween = (a: string, b: string) => {
  const [ay, am] = a.split("-").map(Number);
  const [by, bm] = b.split("-").map(Number);
  return by * 12 + bm - (ay * 12 + am);
};

/** Patching days in [from, to]: the nth weekday of every Nth month, counted from the next one you entered. */
export function patchDays(s: WorkSchedule, from: string, to: string): string[] {
  if (s.patch_dates?.length) return [...s.patch_dates].sort().filter((d) => d >= from && d <= to);
  if (!s.patch_next) return [];
  const out: string[] = [];
  const base = s.patch_next.slice(0, 7);
  for (let ym = from.slice(0, 7); ym <= to.slice(0, 7); ym = addMonthsYM(ym, 1)) {
    const k = monthsBetween(base, ym);
    if (((k % s.patch_every_months) + s.patch_every_months) % s.patch_every_months !== 0) continue;
    const d = nthWeekday(ym, s.patch_nth, s.patch_weekday);
    if (d >= from && d <= to) out.push(d);
  }
  return out;
}
export const nextPatch = (s: WorkSchedule, day: string) => patchDays(s, day, addDays(day, 400))[0] ?? null;

// ---- open time and the day plan ----------------------------------------------------------------------

export type Span = { start: number; end: number };

/** Open time in [start, end) minus busy spans, pieces of at least `min` minutes. */
export function openSpans(start: number, end: number, busy: Span[], min = 15): Span[] {
  const sorted = busy.filter((b) => b.end > start && b.start < end).sort((a, b) => a.start - b.start);
  const out: Span[] = [];
  let at = start;
  for (const b of sorted) {
    if (b.start > at) out.push({ start: at, end: Math.min(b.start, end) });
    at = Math.max(at, b.end);
    if (at >= end) break;
  }
  if (at < end) out.push({ start: at, end });
  return out.filter((s) => s.end - s.start >= min);
}

/** Lunch as a busy span (moves to the nearest open half hour around noon if a meeting sits on it). */
export function lunchSpan(s: WorkSchedule, busy: Span[]): Span | null {
  const at = mins(s.lunch_at);
  if (at == null || !s.lunch_min) return null;
  const fits = (st: number) => !busy.some((b) => b.start < st + s.lunch_min && b.end > st);
  for (const d of [0, 30, -30, 60, -60, 90]) if (fits(at + d)) return { start: at + d, end: at + d + s.lunch_min };
  return null;
}

export type Placed = { task: Task; start: number; end: number };
export type DayPlan = { placed: Placed[]; left: Task[]; lunch: Span | null; open: number; light: boolean };

const isWork = (t: Task) => t.area === "work";
const due = (t: Task) => t.due_at ?? "9999";

/**
 * Fit today's unscheduled tasks into open time: work tasks in work hours (around meetings and lunch), everything
 * else after work until 9 PM. Higher priority and sooner deadlines first; each task keeps its length (30 minutes
 * when it has none). On an on-call or patching day it fills only about two thirds of the open time, so there's room.
 */
export function planDay(tasks: Task[], busy: Span[], s: WorkSchedule, opts: { now?: number | null; light?: boolean; workday?: boolean } = {}): DayPlan {
  const now = opts.now ?? 0;
  const ws = mins(s.work_start)!;
  const we = mins(s.work_end)!;
  const workday = opts.workday ?? true;
  const lunch = workday ? lunchSpan(s, busy) : null;
  const allBusy = lunch ? [...busy, lunch] : busy;
  const round = (m: number) => Math.ceil(m / 15) * 15;
  const workOpen = workday ? openSpans(Math.max(ws, round(now)), we, allBusy) : [];
  const homeOpen = openSpans(Math.max(workday ? we : 9 * 60, round(now)), 21 * 60, allBusy);
  const todo = tasks
    .filter((t) => !t.start_at && t.status !== "done" && t.status !== "dropped")
    .sort((a, b) => (a.priority ?? 9) - (b.priority ?? 9) || due(a).localeCompare(due(b)) || a.created_at.localeCompare(b.created_at));
  const pools = { work: workOpen.map((x) => ({ ...x })), home: homeOpen.map((x) => ({ ...x })) };
  const capOf = (p: Span[]) => p.reduce((t, x) => t + x.end - x.start, 0) * (opts.light ? 0.67 : 1);
  const cap = { work: capOf(pools.work), home: capOf(pools.home) };
  const used = { work: 0, home: 0 };
  const placed: Placed[] = [];
  const left: Task[] = [];
  for (const t of todo) {
    const len = Math.max(15, t.duration_min && t.duration_min > 0 ? t.duration_min : 30);
    const key = isWork(t) && workday ? "work" : "home";
    const slot = used[key] + len <= cap[key] ? pools[key].find((x) => x.end - x.start >= len) : undefined;
    if (!slot) {
      left.push(t);
      continue;
    }
    placed.push({ task: t, start: slot.start, end: slot.start + len });
    slot.start += len;
    used[key] += len;
  }
  return { placed: placed.sort((a, b) => a.start - b.start), left, lunch, open: workOpen.reduce((t, x) => t + x.end - x.start, 0), light: !!opts.light };
}
