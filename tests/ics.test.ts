import { describe, expect, it } from "vitest";
import { parseFeed } from "@/lib/ics";

// Outlook-style feed: Windows time zone names, a weekly meeting with one skipped week and one
// moved week, an all-day event, and a cancelled one.
const ICS = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:Microsoft Exchange Server 2010
BEGIN:VTIMEZONE
TZID:Central Standard Time
BEGIN:STANDARD
DTSTART:16010101T020000
TZOFFSETFROM:-0500
TZOFFSETTO:-0600
RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=1SU;BYMONTH=11
END:STANDARD
BEGIN:DAYLIGHT
DTSTART:16010101T020000
TZOFFSETFROM:-0600
TZOFFSETTO:-0500
RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=2SU;BYMONTH=3
END:DAYLIGHT
END:VTIMEZONE
BEGIN:VEVENT
UID:standup-1
SUMMARY:WMS standup
DTSTART;TZID=Central Standard Time:20261201T090000
DTEND;TZID=Central Standard Time:20261201T091500
RRULE:FREQ=WEEKLY;BYDAY=TU
EXDATE;TZID=Central Standard Time:20261215T090000
END:VEVENT
BEGIN:VEVENT
UID:standup-1
RECURRENCE-ID;TZID=Central Standard Time:20261222T090000
SUMMARY:WMS standup (moved)
DTSTART;TZID=Central Standard Time:20261222T100000
DTEND;TZID=Central Standard Time:20261222T101500
END:VEVENT
BEGIN:VEVENT
UID:pto-1
SUMMARY:PTO
DTSTART;VALUE=DATE:20261224
DTEND;VALUE=DATE:20261225
END:VEVENT
BEGIN:VEVENT
UID:gone-1
SUMMARY:Cancelled sync
STATUS:CANCELLED
DTSTART;TZID=Central Standard Time:20261214T130000
DTEND;TZID=Central Standard Time:20261214T140000
END:VEVENT
BEGIN:VEVENT
UID:one-1
SUMMARY:1:1 with Josh
DTSTART:20261214T200000Z
DTEND:20261214T203000Z
END:VEVENT
END:VCALENDAR`;

describe("parseFeed", () => {
  const ev = parseFeed(ICS, new Date("2026-12-14T00:00:00Z"), new Date("2026-12-28T00:00:00Z"));
  it("expands recurrences with skips and moves, in Chicago time", () => {
    const stand = ev.filter((e) => e.title.startsWith("WMS standup"));
    expect(stand.map((e) => [e.title, e.start_at])).toEqual([
      ["WMS standup (moved)", "2026-12-22T16:00:00.000Z"],
    ]);
  });
  it("keeps one-offs, drops cancelled, handles all-day", () => {
    expect(ev.find((e) => e.title === "1:1 with Josh")?.start_at).toBe("2026-12-14T20:00:00.000Z");
    expect(ev.some((e) => e.title === "Cancelled sync")).toBe(false);
    const pto = ev.find((e) => e.title === "PTO")!;
    expect(pto.all_day).toBe(true);
    expect(pto.start_at).toBe("2026-12-24T06:00:00.000Z");
  });
});
