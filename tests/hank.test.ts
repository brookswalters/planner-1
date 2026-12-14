import { describe, expect, it } from "vitest";
import { medStatus, nextUp, parseLbs, splitVisits, weightTrend, type PetMed, type VetVisit } from "@/lib/hank";

const med = (p: Partial<PetMed>): PetMed => ({ id: "m", pet_id: "p", name: "Heartworm", every_days: 30, last_given: "2026-11-20", doses_left: null, refill_doses: null, active: true, ...p });
const visit = (visit_on: string, reason = "Checkup"): VetVisit => ({ id: visit_on, pet_id: "p", visit_on, reason, notes: null, task_id: null });

describe("medStatus", () => {
  it("counts down to the next dose", () => {
    expect(medStatus(med({}), "2026-12-13")).toMatchObject({ due: "2026-12-20", daysUntil: 7, text: "Due in 7 days", tone: "ok" });
    expect(medStatus(med({}), "2026-12-18").tone).toBe("soon");
    expect(medStatus(med({}), "2026-12-20").text).toBe("Due today");
    expect(medStatus(med({}), "2026-12-22")).toMatchObject({ text: "Overdue 2 days", tone: "due" });
  });
  it("asks for a start date and flags refills", () => {
    expect(medStatus(med({ last_given: null }), "2026-12-13").tone).toBe("unknown");
    expect(medStatus(med({ doses_left: 1 }), "2026-12-13").refill).toBe(true);
    expect(medStatus(med({ doses_left: 2 }), "2026-12-13").refill).toBe(false);
  });
});

describe("visits and weights", () => {
  it("splits upcoming from history", () => {
    const { upcoming, past } = splitVisits([visit("2026-10-01"), visit("2027-01-05"), visit("2026-12-13"), visit("2026-11-01")], "2026-12-13");
    expect(upcoming.map((v) => v.visit_on)).toEqual(["2026-12-13", "2027-01-05"]);
    expect(past.map((v) => v.visit_on)).toEqual(["2026-11-01", "2026-10-01"]);
  });
  it("reports the latest weight and the change", () => {
    const w = weightTrend([
      { id: "1", pet_id: "p", day: "2026-12-01", lbs: 71.5 },
      { id: "2", pet_id: "p", day: "2026-11-01", lbs: 72 },
      { id: "3", pet_id: "p", day: "2026-12-10", lbs: 70.8 },
    ]);
    expect(w.last?.lbs).toBe(70.8);
    expect(w.change).toBe(-0.7);
    expect(parseLbs("72.35 lb")).toBe(72.4);
    expect(parseLbs("abc")).toBeNull();
  });
});

describe("nextUp", () => {
  it("puts refills and due doses first, then the vet", () => {
    const s = nextUp([med({ last_given: "2026-11-15", doses_left: 1 })], [visit("2026-12-17", "Shots")], "2026-12-13", (d) => d.slice(5));
    expect(s).toBe("Refill Heartworm · Heartworm: due in 2 days");
    expect(nextUp([], [visit("2026-12-17", "Shots")], "2026-12-13", (d) => d.slice(5))).toBe("Vet 12-17: Shots");
    expect(nextUp([], [visit("2027-03-01")], "2026-12-13", (d) => d)).toBeNull();
  });
});
