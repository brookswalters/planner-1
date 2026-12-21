// All "day" logic runs in America/Chicago, whatever timezone the device is in.
export const TZ = "America/Chicago";

const dateFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const partsFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

function parts(d: Date) {
  const out: Record<string, number> = {};
  for (const p of partsFmt.formatToParts(d)) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return out as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

/** YYYY-MM-DD for "now" (or a given instant) in Chicago. */
export function todayCT(now: Date = new Date()): string {
  return dateFmt.format(now);
}

/** Calendar date math on YYYY-MM-DD strings (timezone-free). */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

/** 0 = Monday … 6 = Sunday for a YYYY-MM-DD date. */
export function weekdayIndex(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

/** Monday..Sunday of the week that contains `date`. */
export function weekDates(date: string): string[] {
  const monday = addDays(date, -weekdayIndex(date));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** Offset of Chicago from UTC, in minutes, at a given instant (e.g. -300 in CDT). */
function offsetMinutes(at: Date): number {
  const p = parts(at);
  const asUTC = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUTC - Math.floor(at.getTime() / 1000) * 1000) / 60_000);
}

/** The instant (ISO, UTC) for a Chicago wall-clock date + minutes after midnight. */
export function ctToISO(date: string, minutesOfDay: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, minutesOfDay);
  let ts = guess - offsetMinutes(new Date(guess)) * 60_000;
  // Second pass handles the hour around a DST switch.
  ts = guess - offsetMinutes(new Date(ts)) * 60_000;
  return new Date(ts).toISOString();
}

/** Chicago calendar date of an instant. */
export function ctDateOf(iso: string): string {
  return todayCT(new Date(iso));
}

/** Minutes after Chicago midnight for an instant. */
export function ctMinutesOf(iso: string | Date): number {
  const p = parts(typeof iso === "string" ? new Date(iso) : iso);
  return p.hour * 60 + p.minute;
}

/** "9:30a" style label. */
export function formatClock(minutesOfDay: number): string {
  const h = Math.floor(minutesOfDay / 60) % 24;
  const m = minutesOfDay % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "a" : "p"}`;
}

export function formatTimeOf(iso: string): string {
  return formatClock(ctMinutesOf(iso));
}

/** "HH:MM" for <input type="time">. */
export function toTimeInput(iso: string | null): string {
  if (!iso) return "";
  const mins = ctMinutesOf(iso);
  return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
}

export function fromTimeInput(date: string, hhmm: string): string | null {
  if (!/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(":").map(Number);
  return ctToISO(date, h * 60 + m);
}

export function prettyDate(date: string, today = todayCT()): string {
  const diff = daysBetween(today, date);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

/** Like prettyDate, but names the year when it isn't this year ("Dec 21, 2027"), so a date a year out isn't read as this week. */
export function prettyDateYear(date: string, today = todayCT()): string {
  if (Math.abs(daysBetween(today, date)) <= 1 || date.slice(0, 4) === today.slice(0, 4)) return prettyDate(date, today);
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
}

export function longDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}
