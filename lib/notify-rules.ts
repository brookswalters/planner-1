// Pure rules for when a notification may go out. All times are Chicago minutes-of-day.

/** "HH:MM" or "HH:MM:SS" → minutes after midnight; null stays null. */
export function minutesOf(t: string | null | undefined): number | null {
  if (!t) return null;
  const [h, m] = t.split(":").map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
}

/** True inside quiet hours. Handles overnight windows like 21:30 → 07:00. Equal or unset = no quiet hours. */
export function inQuiet(nowMin: number, start: string | null, end: string | null): boolean {
  const s = minutesOf(start);
  const e = minutesOf(end);
  if (s === null || e === null || s === e) return false;
  return s < e ? nowMin >= s && nowMin < e : nowMin >= s || nowMin < e;
}

/** A scheduled message (summary / weekly nudge) is due from its time until 2 hours after; later than that it's skipped for the day. */
export function scheduledState(nowMin: number, at: string | null): "early" | "due" | "missed" | "off" {
  const t = minutesOf(at);
  if (t === null) return "off";
  if (nowMin < t) return "early";
  return nowMin <= t + 120 ? "due" : "missed";
}

export const MAX_DAILY_CAP = 4;
export function clampCap(n: number | null | undefined): number {
  return Math.min(MAX_DAILY_CAP, Math.max(1, Math.round(n ?? MAX_DAILY_CAP)));
}
