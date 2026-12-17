import { describe, expect, it } from "vitest";
import { isoDay, occursOn, repeatLabel, seriesDays, seriesKey, seriesOfEvent } from "@/lib/event-series";

const s = (freq: "weekdays" | "weekly" | "biweekly" | "monthly", first_day: string, until: string | null = null) => ({ freq, first_day, until });

describe("event series", () => {
  it("every weekday skips weekends and days before the first", () => {
    const x = s("weekdays", "2026-12-14");
    expect(occursOn(x, "2026-12-13")).toBe(false);
    expect(occursOn(x, "2026-12-18")).toBe(true);
    expect(occursOn(x, "2026-12-19")).toBe(false);
    expect(occursOn(x, "2027-01-04")).toBe(true);
  });
  it("weekly and every other week keep the weekday", () => {
    expect(occursOn(s("weekly", "2026-12-15"), "2026-12-22")).toBe(true);
    expect(occursOn(s("weekly", "2026-12-15"), "2026-12-23")).toBe(false);
    const b = s("biweekly", "2026-12-15");
    expect(occursOn(b, "2026-12-22")).toBe(false);
    expect(occursOn(b, "2026-12-29")).toBe(true);
    expect(occursOn(b, "2027-03-23")).toBe(true); // across the DST switch
  });
  it("monthly is the same nth weekday, and a 5th means last", () => {
    const m = s("monthly", "2026-12-08"); // 2nd Tuesday
    expect(occursOn(m, "2027-01-12")).toBe(true);
    expect(occursOn(m, "2027-01-05")).toBe(false);
    const last = s("monthly", "2026-12-29"); // 5th Tuesday = last
    expect(occursOn(last, "2027-01-26")).toBe(true);
    expect(occursOn(last, "2027-03-30")).toBe(true);
    expect(occursOn(last, "2027-03-23")).toBe(false);
  });
  it("stops after until", () => {
    const x = s("weekly", "2026-12-15", "2027-01-05");
    expect(occursOn(x, "2027-01-05")).toBe(true);
    expect(occursOn(x, "2027-01-12")).toBe(false);
  });
  it("labels and keys", () => {
    expect(repeatLabel("weekly", "2026-12-15")).toBe("Every Tuesday");
    expect(repeatLabel("biweekly", "2026-12-15")).toBe("Every other Tuesday");
    expect(repeatLabel("monthly", "2026-12-29")).toBe("Monthly on the last Tuesday");
    expect(seriesKey("  [Daily]  Stand Up ", "10:30:00")).toBe(seriesKey("[daily] stand up", "10:30"));
  });
  it("skips days and finds a meeting's series", () => {
    expect(occursOn({ ...s("weekdays", "2026-12-14"), skips: ["2026-12-24"] }, "2026-12-24")).toBe(false);
    expect(occursOn({ ...s("weekdays", "2026-12-14"), skips: ["2026-12-24"] }, "2026-12-23")).toBe(true);
    expect(seriesOfEvent("ser|0b6c2f9e-1111-4a2b-9c3d-123456789abc|2026-12-24")).toEqual({ seriesId: "0b6c2f9e-1111-4a2b-9c3d-123456789abc", day: "2026-12-24" });
    expect(seriesOfEvent("shot|u1|2026-12-24|10:30|x")).toBeNull();
  });
  it("one-off, daily and yearly events", () => {
    expect(occursOn(s2("once", "2027-03-03"), "2027-03-03")).toBe(true);
    expect(occursOn(s2("once", "2027-03-03"), "2027-03-10")).toBe(false);
    expect(occursOn(s2("daily", "2027-03-03"), "2027-03-06")).toBe(true);
    expect(occursOn(s2("yearly", "2024-02-29"), "2027-02-28")).toBe(true);
    expect(occursOn(s2("yearly", "2024-02-29"), "2028-02-28")).toBe(false);
    expect(occursOn(s2("yearly", "2024-02-29"), "2028-02-29")).toBe(true);
    expect(repeatLabel("yearly", "2024-02-29")).toBe("Every year on Feb 29");
    expect(repeatLabel("once", "2024-02-29")).toBe("Doesn't repeat");
  });
});
const s2 = (freq: "once" | "daily" | "yearly", first_day: string) => ({ freq, first_day, until: null });

describe("repeating on several weekdays", () => {
  const mwf = { freq: "weekly" as const, first_day: "2026-12-14", until: null, days: [1, 3, 5] };
  it("meets on each picked day", () => {
    const week = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"];
    expect(week.filter((d) => occursOn(mwf, d))).toEqual(["2026-12-14", "2026-12-16", "2026-12-18"]);
    expect(repeatLabel("weekly", "2026-12-14", [5, 1, 3])).toBe("Every Mon, Wed, Fri");
    expect(repeatLabel("weekly", "2026-12-14", [1, 2, 3, 4, 5])).toBe("Every weekday");
  });
  it("every other week counts whole weeks from the first one", () => {
    const tth = { freq: "biweekly" as const, first_day: "2026-12-15", until: null, days: [2, 4] };
    const days = Array.from({ length: 21 }, (_, i) => new Date(Date.UTC(2026, 11, 14 + i)).toISOString().slice(0, 10));
    expect(days.filter((d) => occursOn(tth, d))).toEqual(["2026-12-15", "2026-12-17", "2026-12-29", "2026-12-31"]);
    expect(repeatLabel("biweekly", "2026-12-15", [2, 4])).toBe("Every other week on Tue, Thu");
  });
  it("one day or none keeps the old label", () => {
    expect(repeatLabel("weekly", "2026-12-14", [1])).toBe("Every Monday");
    expect(seriesDays("2026-12-16", [])).toEqual([3]);
    expect(isoDay("2026-12-20")).toBe(7);
  });
});
