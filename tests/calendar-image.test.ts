import { describe, expect, it } from "vitest";
import { shotPrefix, shotRows, validateShotEvents } from "@/lib/calendar-image";

describe("screenshot events", () => {
  it("keeps good events, fixes missing ends, drops junk", () => {
    const out = validateShotEvents([
      { title: " WMS standup ", date: "2026-12-15", start: "09:00", end: "09:15", all_day: false },
      { title: "1:1 Sam", date: "2026-12-15", start: "14:00", end: null, all_day: false },
      { title: "Backwards", date: "2026-12-15", start: "15:00", end: "14:00", all_day: false },
      { title: "PTO", date: "2026-12-24", start: null, end: null, all_day: true, repeats: "fortnightly" },
      { title: "[Daily] Stand Up", date: "2026-12-14", start: "10:30", end: "11:00", all_day: false, repeats: "weekdays" },
      { title: "bad time", date: "2026-12-15", start: "9am", end: null, all_day: false },
      { title: "bad date", date: "Tuesday", start: "09:00", end: "10:00", all_day: false },
      { nope: true },
    ]);
    expect(out).toEqual([
      { title: "[Daily] Stand Up", date: "2026-12-14", start: "10:30", end: "11:00", all_day: false, repeats: "weekdays" },
      { title: "WMS standup", date: "2026-12-15", start: "09:00", end: "09:15", all_day: false, repeats: "none" },
      { title: "1:1 Sam", date: "2026-12-15", start: "14:00", end: "14:30", all_day: false, repeats: "none" },
      { title: "Backwards", date: "2026-12-15", start: "15:00", end: "15:30", all_day: false, repeats: "none" },
      { title: "PTO", date: "2026-12-24", start: null, end: null, all_day: true, repeats: "none" },
    ]);
  });
  it("turns them into work-calendar rows in Chicago time", () => {
    const [a, b] = shotRows("u1", [
      { title: "Standup", date: "2026-12-15", start: "09:00", end: "09:15", all_day: false },
      { title: "PTO", date: "2026-12-24", start: null, end: null, all_day: true },
    ]);
    expect(a).toMatchObject({ id: "shot|u1|2026-12-15|09:00|Standup", calendar: "work", start_at: "2026-12-15T15:00:00.000Z", end_at: "2026-12-15T15:15:00.000Z" });
    expect(b).toMatchObject({ all_day: true, start_at: "2026-12-24T06:00:00.000Z", end_at: "2026-12-25T06:00:00.000Z" });
  });
  it("keeps Apple Calendar screenshots on the personal calendar, apart from work ones", () => {
    const [a] = shotRows("u1", [{ title: "Vet: cats", date: "2026-12-16", start: "17:30", end: "18:00", all_day: false }], "personal");
    expect(a).toMatchObject({ id: "shotp|u1|2026-12-16|17:30|Vet: cats", calendar: "personal" });
    // Re-uploading one calendar's day must not clear the other's.
    expect(a.id.startsWith(shotPrefix("u1", "work", "2026-12-16"))).toBe(false);
    expect(a.id.startsWith(shotPrefix("u1", "personal", "2026-12-16"))).toBe(true);
  });
});
