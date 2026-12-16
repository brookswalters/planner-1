// Focus sessions (pure): the running timer kept on the device, and hours by area.
import { AREAS, type Area } from "@/lib/types";

export type Running = { taskId: string | null; title: string; area: Area; startedAt: number; minutes: number; pausedAt?: number | null; pausedMs?: number };
export type Session = { area: string; minutes: number; started_at: string; task_id: string | null };

export const FOCUS_KEY = "lifehub:focus";
export const FOCUS_EVENT = "lifehub:focus-changed";
export const LENGTHS = [15, 25, 50];

/** Milliseconds spent focusing so far (pauses don't count). */
export function elapsedMs(r: Running, now: number) {
  const end = r.pausedAt ?? now;
  return Math.max(0, end - r.startedAt - (r.pausedMs ?? 0));
}
export const remainingMs = (r: Running, now: number) => Math.max(0, r.minutes * 60_000 - elapsedMs(r, now));
export const clockOf = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
/** Whole minutes to log for a session that stopped now (at least 1 once you've started). */
export const minutesToLog = (r: Running, now: number) => Math.min(r.minutes, Math.max(1, Math.round(elapsedMs(r, now) / 60_000)));

/** Hours by area for sessions in a window, biggest first. */
export function hoursByArea(sessions: Session[]) {
  const by = new Map<string, number>();
  for (const s of sessions) by.set(s.area, (by.get(s.area) ?? 0) + s.minutes);
  return [...by.entries()]
    .filter(([a]) => (AREAS as readonly string[]).includes(a))
    .map(([area, minutes]) => ({ area: area as Area, minutes }))
    .sort((a, b) => b.minutes - a.minutes);
}
export const hm = (min: number) => (min < 60 ? `${min}m` : `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ""}`);
