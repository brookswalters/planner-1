// Apple Health → sleep, steps and resting heart rate, one entry a day. Pure; the route saves it.
// Accepts Health Auto Export's REST format ({data:{metrics:[{name, units, data:[…]}]}}) or, from a
// Shortcut, {date, steps, sleep_hours | sleep_minutes, resting_hr} (or a list of those).
// Health data is owner-only and never sent to Claude.
import { ctDateOf } from "./time";
import { parseWhen } from "./apple-fitness";
export { hasHealthMetrics } from "./apple-fitness";

export type DailyHealth = {
  day: string;
  steps?: number;
  sleep_min?: number;
  in_bed_min?: number;
  deep_min?: number;
  rem_min?: number;
  resting_hr?: number;
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): number | null => {
  if (isObj(v)) return num(v.qty ?? v.value);
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(",", ".")) : NaN;
  return Number.isFinite(n) ? n : null;
};
const dayOf = (v: unknown, now: Date) => {
  // A bare date is that day (not UTC midnight, which is the evening before in Chicago).
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.trim())) return v.trim() <= ctDateOf(new Date(now.getTime() + 86_400_000).toISOString()) ? v.trim() : null;
  const d = parseWhen(v);
  if (!d || d.getTime() > now.getTime() + 86_400_000) return null;
  return ctDateOf(d.toISOString());
};
/** Hours → minutes, unless the units (or a big number) say it's already minutes. */
const toMin = (v: unknown, units: string) => {
  const n = num(v);
  if (n == null || n < 0) return null;
  return Math.round(/^min/.test(units) || n > 24 ? n : n * 60);
};

/** One entry per day, with whatever the payload had for that day. */
export function parseAppleDaily(body: unknown, now: Date = new Date()): DailyHealth[] {
  const days = new Map<string, DailyHealth & { _hr?: number[]; _steps?: number }>();
  const at = (day: string) => days.get(day) ?? days.set(day, { day }).get(day)!;
  const data = isObj(body) && isObj(body.data) ? body.data : body;

  if (isObj(data) && Array.isArray(data.metrics)) {
    for (const m of data.metrics.slice(0, 50)) {
      if (!isObj(m) || !Array.isArray(m.data)) continue;
      const name = String(m.name ?? "").toLowerCase().replace(/[\s-]+/g, "_");
      const units = String(m.units ?? "").toLowerCase();
      for (const p of m.data.slice(0, 5000)) {
        if (!isObj(p)) continue;
        if (name === "step_count" || name === "steps") {
          const day = dayOf(p.date ?? p.startDate, now);
          const n = num(p.qty);
          if (day && n != null && n >= 0) {
            const e = at(day);
            e._steps = (e._steps ?? 0) + n; // hourly or daily points: add them up
          }
        } else if (name === "sleep_analysis") {
          // Aggregated: {date, totalSleep|asleep, inBed, deep, rem, sleepEnd}. Raw: {startDate, endDate, value}.
          const raw = typeof p.value === "string" && (p.endDate || p.end);
          const day = dayOf(p.sleepEnd ?? p.endDate ?? p.end ?? p.date, now);
          if (!day) continue;
          const e = at(day);
          if (raw) {
            const s = parseWhen(p.startDate ?? p.start), t = parseWhen(p.endDate ?? p.end);
            if (!s || !t || t <= s) continue;
            const mins = Math.round((t.getTime() - s.getTime()) / 60000);
            const v = String(p.value).toLowerCase();
            if (/in ?bed/.test(v)) e.in_bed_min = (e.in_bed_min ?? 0) + mins;
            else if (!/awake/.test(v)) {
              e.sleep_min = (e.sleep_min ?? 0) + mins;
              if (/deep/.test(v)) e.deep_min = (e.deep_min ?? 0) + mins;
              if (/rem/.test(v)) e.rem_min = (e.rem_min ?? 0) + mins;
            }
          } else {
            const pickMax = (cur: number | undefined, v: number | null) => (v == null ? cur : Math.max(cur ?? 0, v)); // watch + phone: don't add
            e.sleep_min = pickMax(e.sleep_min, toMin(p.totalSleep ?? p.asleep, units));
            e.in_bed_min = pickMax(e.in_bed_min, toMin(p.inBed, units));
            e.deep_min = pickMax(e.deep_min, toMin(p.deep, units));
            e.rem_min = pickMax(e.rem_min, toMin(p.rem, units));
          }
        } else if (name === "resting_heart_rate") {
          const day = dayOf(p.date ?? p.startDate, now);
          const n = num(p.qty ?? p.Avg ?? p.avg);
          if (day && n != null && n >= 20 && n <= 250) (at(day)._hr ??= []).push(n);
        }
      }
    }
  } else {
    // Shortcut: one day or a list of days.
    for (const p of (Array.isArray(body) ? body : [body]).slice(0, 400)) {
      if (!isObj(p)) continue;
      const day = dayOf(p.date ?? p.day ?? now.toISOString(), now);
      if (!day) continue;
      const e = at(day);
      const steps = num(p.steps);
      if (steps != null && steps >= 0) e._steps = steps;
      const sl = p.sleep_minutes != null ? toMin(p.sleep_minutes, "min") : p.sleep_hours != null ? toMin(p.sleep_hours, "hr") : null;
      if (sl != null) e.sleep_min = sl;
      const hr = num(p.resting_hr);
      if (hr != null && hr >= 20 && hr <= 250) e._hr = [hr];
    }
  }

  const out: DailyHealth[] = [];
  for (const { _hr, _steps, ...e } of days.values()) {
    if (_steps != null) e.steps = Math.min(200000, Math.round(_steps));
    if (_hr?.length) e.resting_hr = Math.round(_hr.reduce((a, b) => a + b, 0) / _hr.length);
    for (const k of ["sleep_min", "in_bed_min", "deep_min", "rem_min"] as const) if (e[k] != null) e[k] = Math.min(1440, e[k]!);
    if (Object.keys(e).length > 1) out.push(e);
  }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}

/** "7h 12m" */
export const hoursMin = (m: number) => `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;

/** Average of the non-empty values, rounded; null if none. */
export function avg(xs: (number | null | undefined)[]): number | null {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
}
