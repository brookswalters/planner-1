// Repeating meetings (from a calendar screenshot). Mirrors event_series_on() in
// supabase/migrations/20270110000000_event_series.sql.

/** What a screenshot meeting can be set to (Claude picks from these). */
export const REPEATS = ["none", "weekdays", "weekly", "biweekly", "monthly"] as const;
export type Repeats = (typeof REPEATS)[number];
/** Every schedule a series can have; "once" is a one-off event of your own. */
export const FREQS = ["once", "daily", "weekdays", "weekly", "biweekly", "monthly", "yearly"] as const;
export type Freq = (typeof FREQS)[number];

export type EventSeries = {
  id: string;
  calendar: "work" | "personal";
  title: string;
  start_time: string | null; // "HH:MM" or "HH:MM:SS"
  end_time: string | null;
  all_day: boolean;
  freq: Freq;
  first_day: string;
  until: string | null;
  /** Days left out (holiday, cancelled). */
  skips?: string[];
  /** Days at another time: { "YYYY-MM-DD": { start: "HH:MM", end: "HH:MM" } }. */
  moves?: Record<string, { start: string; end: string }>;
  location?: string | null;
  source?: "screenshot" | "app";
};

const WD = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ORD = ["1st", "2nd", "3rd", "4th", "last"];

const parse = (d: string) => new Date(`${d}T12:00:00Z`);
const dow = (d: string) => parse(d).getUTCDay();
const dom = (d: string) => parse(d).getUTCDate();
/** 0..3 = 1st..4th weekday of the month, 4 = 5th (treated as "last"). */
const nth = (d: string) => Math.floor((dom(d) - 1) / 7);
const isLast = (d: string) => parse(d).getUTCMonth() !== new Date(parse(d).getTime() + 7 * 864e5).getUTCMonth();

export function occursOn(s: Pick<EventSeries, "freq" | "first_day" | "until"> & { skips?: string[] }, d: string): boolean {
  if (d < s.first_day || (s.until && d > s.until) || s.skips?.includes(d)) return false;
  const w = dow(d);
  switch (s.freq) {
    case "once":
      return d === s.first_day;
    case "daily":
      return true;
    case "yearly": {
      if (d.slice(5) === s.first_day.slice(5)) return true;
      const y = +d.slice(0, 4);
      const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
      return s.first_day.slice(5) === "02-29" && !leap && d.slice(5) === "02-28";
    }
    case "weekdays":
      return w >= 1 && w <= 5;
    case "weekly":
      return w === dow(s.first_day);
    case "biweekly": {
      const days = Math.round((parse(d).getTime() - parse(s.first_day).getTime()) / 864e5);
      return w === dow(s.first_day) && Math.floor(days / 7) % 2 === 0;
    }
    case "monthly":
      return w === dow(s.first_day) && (nth(s.first_day) === 4 ? isLast(d) : nth(d) === nth(s.first_day));
  }
}

/** "Every weekday", "Every Tuesday", "Every other Tuesday", "Monthly on the 2nd Tuesday". */
export function repeatLabel(freq: Repeats | Freq, firstDay: string): string {
  const w = WD[dow(firstDay)];
  switch (freq) {
    case "none":
    case "once":
      return "Doesn't repeat";
    case "daily":
      return "Every day";
    case "yearly":
      return `Every year on ${parse(firstDay).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`;
    case "weekdays":
      return "Every weekday";
    case "weekly":
      return `Every ${w}`;
    case "biweekly":
      return `Every other ${w}`;
    case "monthly":
      return `Monthly on the ${ORD[nth(firstDay)]} ${w}`;
  }
}

/** Key to spot a screenshot meeting that a series already covers. */
export const seriesKey = (title: string, start: string | null) => `${title.trim().toLowerCase().replace(/\s+/g, " ")}|${start ? start.slice(0, 5) : "allday"}`;

/** The series and day of a repeating meeting's event id ("ser|<series id>|<YYYY-MM-DD>"), else null. */
export function seriesOfEvent(id: string): { seriesId: string; day: string } | null {
  const m = /^ser\|([0-9a-f-]{36})\|(\d{4}-\d{2}-\d{2})$/.exec(id);
  return m ? { seriesId: m[1], day: m[2] } : null;
}
