import { describe, expect, it } from "vitest";
import { addDays, ctMinutesOf, ctToISO, daysBetween, todayCT, weekDates } from "@/lib/time";

describe("Chicago day boundaries", () => {
  it("11:30pm CT is still 'today' even though UTC has rolled over", () => {
    // 2026-12-12 23:30 CST = 2026-12-13 05:30 UTC
    expect(todayCT(new Date("2026-12-13T05:30:00Z"))).toBe("2026-12-12");
    // 00:10 CST the next day
    expect(todayCT(new Date("2026-12-13T06:10:00Z"))).toBe("2026-12-13");
  });

  it("handles daylight time (CDT, UTC-5)", () => {
    expect(todayCT(new Date("2026-07-04T04:59:00Z"))).toBe("2026-07-03");
    expect(todayCT(new Date("2026-07-04T05:00:00Z"))).toBe("2026-07-04");
  });

  it("ctToISO converts wall-clock CT to the right instant in winter and summer", () => {
    expect(ctToISO("2026-12-12", 9 * 60)).toBe("2026-12-12T15:00:00.000Z");
    expect(ctToISO("2026-07-04", 9 * 60)).toBe("2026-07-04T14:00:00.000Z");
    expect(ctToISO("2026-12-13", 0)).toBe("2026-12-13T06:00:00.000Z");
  });

  it("ctToISO survives the DST switch days", () => {
    // 2026-03-08: clocks jump 2am -> 3am. 9am that day is CDT.
    expect(ctToISO("2026-03-08", 9 * 60)).toBe("2026-03-08T14:00:00.000Z");
    // 2026-11-01: clocks fall back. 9am is CST.
    expect(ctToISO("2026-11-01", 9 * 60)).toBe("2026-11-01T15:00:00.000Z");
  });

  it("round-trips minutes of day", () => {
    expect(ctMinutesOf(ctToISO("2026-12-12", 14 * 60 + 15))).toBe(14 * 60 + 15);
  });

  it("date math", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(daysBetween("2026-12-01", "2026-12-12")).toBe(11);
    expect(weekDates("2026-12-12")[0]).toBe("2026-12-07"); // Saturday -> Monday the 7th
    expect(weekDates("2026-12-14")[0]).toBe("2026-12-14"); // Monday
  });
});
