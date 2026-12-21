import { describe, expect, it } from "vitest";
import type { Doc } from "@/lib/documents";
import { radarItems } from "@/lib/radar";
import { nextExpiry, passportCheck, passportNote, plusMonths, stage, upcomingRenewals } from "@/lib/renewals";

const doc = (o: Partial<Doc>): Doc => ({ id: "x", kind: "other", title: "Thing", bought_on: null, expires_on: null, amount: null, notes: null, file_path: null, file_type: null, ...o }) as Doc;
const empty = { recurring: [], cars: [], carItems: [], meds: [], petMeds: [], pets: [] };

describe("plusMonths / nextExpiry", () => {
  it("keeps the day, clamping to month end", () => {
    expect(plusMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(plusMonths("2024-02-29", 12)).toBe("2025-02-28");
    expect(plusMonths("2027-03-15", 120)).toBe("2037-03-15");
  });
  it("rolls past today when renewed late", () => {
    expect(nextExpiry("2027-01-10", 12, "2027-01-05")).toBe("2028-01-10");
    expect(nextExpiry("2025-01-10", 12, "2027-01-05")).toBe("2027-01-10");
  });
});

describe("upcomingRenewals", () => {
  const today = "2027-01-01";
  it("lists docs and car dates in the next year, soonest first", () => {
    const r = upcomingRenewals(
      [doc({ id: "a", title: "Passport", kind: "id", expires_on: "2027-08-01" }), doc({ id: "b", expires_on: "2028-06-01" }), doc({ id: "c", kind: "insurance", title: "Renters", expires_on: "2027-02-01" })],
      [{ id: "car", name: "Truck", active: true, registration_due: "2027-03-01", inspection_due: null, insurance_renews: null }],
      today,
    );
    expect(r.map((x) => x.key)).toEqual(["d:c", "c:car:Registration", "d:a"]);
    expect(r[2].lead).toBe(180);
  });
  it("drops ended warranties but keeps a lapsed repeating ID", () => {
    const r = upcomingRenewals(
      [doc({ id: "w", kind: "warranty", expires_on: "2026-12-20" }), doc({ id: "l", kind: "id", title: "License", expires_on: "2026-06-01", renew_months: 96 }), doc({ id: "o", expires_on: "2026-06-01" })],
      [],
      today,
    );
    expect(r.map((x) => x.key)).toEqual(["d:l"]);
  });
});

describe("stage", () => {
  it("is null until the lead window, then start, final, late", () => {
    expect(stage({ days: 40, lead: 30 })).toBeNull();
    expect(stage({ days: 30, lead: 30 })).toBe("start");
    expect(stage({ days: 14, lead: 30 })).toBe("final");
    expect(stage({ days: -1, lead: 30 })).toBe("late");
  });
});

describe("passportCheck", () => {
  const today = "2027-01-01";
  const passport = doc({ id: "p", kind: "id", title: "Passport", expires_on: "2027-09-01" });
  const trips = [
    { id: "t1", destination: "Somewhere warm", start_on: "2027-05-01", end_on: "2027-05-08" },
    { id: "t2", destination: "Early trip", start_on: "2027-01-20", end_on: "2027-01-25" },
    { id: "t3", destination: "Way later", start_on: "2029-01-01", end_on: "2029-01-05" },
  ];
  it("flags trips within 18 months that end less than 6 months before it runs out", () => {
    expect(passportCheck([passport], trips, today).map((x) => x.trip.id)).toEqual(["t1"]);
  });
  it("is quiet with no passport", () => {
    expect(passportCheck([doc({ kind: "id", title: "License", expires_on: "2027-02-01" })], trips, today)).toEqual([]);
  });
  it("adds a radar row on the full radar only", () => {
    const src = { ...empty, docs: [passport], trips };
    expect(radarItems(src, today).some((x) => x.key === "pt:p")).toBe(true);
    expect(radarItems(src, today, 7).some((x) => x.key === "pt:p")).toBe(false);
  });
  it("folds several trips into one line", () => {
    const more = [...trips, { id: "t4", destination: "Second", start_on: "2027-06-01", end_on: "2027-06-03" }];
    expect(passportNote([passport], more, today)?.title).toBe("Passport before Somewhere warm and 1 more trip");
    expect(passportNote([passport], [], today)).toBeNull();
  });
});

describe("remind_days", () => {
  it("overrides the default lead on the radar", () => {
    const d = doc({ id: "m", title: "Membership", expires_on: "2027-03-15", remind_days: 90 });
    expect(radarItems({ ...empty, docs: [d] }, "2027-01-01").some((x) => x.key === "d:m")).toBe(true);
    expect(radarItems({ ...empty, docs: [{ ...d, remind_days: null }] }, "2027-01-01").some((x) => x.key === "d:m")).toBe(false);
  });
});
