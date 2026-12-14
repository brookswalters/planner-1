import "server-only";
import ical, { type VEvent } from "node-ical";

export type FeedEvent = { key: string; title: string; start_at: string; end_at: string; all_day: boolean };

const text = (v: unknown): string => {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "object" && "val" in (v as object)) return String((v as { val: unknown }).val ?? "");
  return String(v);
};

/** Chicago-midnight ISO for an all-day date (ICS all-day dates are floating calendar days). */
function allDayISO(d: Date): string {
  const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  // Midnight Chicago, computed with the same two-pass offset trick as lib/time.ts.
  const guess = new Date(`${ymd}T06:00:00Z`);
  const off = (dt: Date) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
        .formatToParts(dt)
        .map((x) => [x.type, x.value]),
    );
    return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - dt.getTime()) / 60000;
  };
  let t = Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10)) - off(guess) * 60000;
  t = Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10)) - off(new Date(t)) * 60000;
  return new Date(t).toISOString();
}

/**
 * Parse an ICS feed into the events between `from` and `to`, with recurring events expanded,
 * exceptions removed and moved occurrences applied. Cancelled events are dropped.
 */
export function parseFeed(ics: string, from: Date, to: Date): FeedEvent[] {
  const data = ical.sync.parseICS(ics);
  const out: FeedEvent[] = [];
  for (const raw of Object.values(data)) {
    if (!raw || raw.type !== "VEVENT") continue;
    const ev = raw as VEvent;
    if (String(ev.status ?? "").toUpperCase() === "CANCELLED") continue;
    if (ev.recurrenceid) continue; // overrides are applied through their base event
    let instances;
    try {
      instances = ical.expandRecurringEvent(ev, { from, to, expandOngoing: true });
    } catch {
      continue;
    }
    for (const inst of instances) {
      const e = inst.event ?? ev;
      if (String(e.status ?? "").toUpperCase() === "CANCELLED") continue;
      const start = new Date(inst.start);
      const end = new Date(inst.end ?? inst.start);
      const all_day = !!inst.isFullDay;
      const s = all_day ? allDayISO(start) : start.toISOString();
      const en = all_day ? allDayISO(end) : end.toISOString();
      if (new Date(en) < from || new Date(s) > to) continue;
      out.push({ key: `${text(ev.uid) || text(ev.summary)}|${s}`, title: text(inst.summary || e.summary) || "Busy", start_at: s, end_at: en, all_day });
    }
  }
  return out.sort((a, b) => a.start_at.localeCompare(b.start_at));
}
