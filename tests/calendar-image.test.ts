import { describe, expect, it } from "vitest";
import { shotRows, validateShotEvents } from "@/lib/calendar-image";

describe("screenshot events", () => {
  it("keeps good events, fixes missing ends, drops junk", () => {
    const out = validateShotEvents([
      { title: " WMS standup ", date: "2026-12-15", start: "09:00", end: "09:15", all_day: false },
      { title: "1:1 Josh", date: "2026-12-15", start: "14:00", end: null, all_day: false },
      { title: "Backwards", date: "2026-12-15", start: "15:00", end: "14:00", all_day: false },
      { title: "PTO", date: "2026-12-24", start: null, end: null, all_day: true },
      { title: "bad time", date: "2026-12-15", start: "9am", end: null, all_day: false },
      { title: "bad date", date: "Tuesday", start: "09:00", end: "10:00", all_day: false },
      { nope: true },
    ]);
    expect(out).toEqual([
      { title: "WMS standup", date: "2026-12-15", start: "09:00", end: "09:15", all_day: false },
      { title: "1:1 Josh", date: "2026-12-15", start: "14:00", end: "14:30", all_day: false },
      { title: "Backwards", date: "2026-12-15", start: "15:00", end: "15:30", all_day: false },
      { title: "PTO", date: "2026-12-24", start: null, end: null, all_day: true },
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
});
