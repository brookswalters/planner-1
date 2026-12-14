import { describe, expect, it } from "vitest";
import {
  chargeMatches,
  medStatus,
  nextUp,
  parseCost,
  parseLbs,
  splitVisits,
  vetCategory,
  vetMoneyState,
  vetYearTotal,
  weightTrend,
  type Charge,
  type PetMed,
  type VetVisit,
} from "@/lib/hank";

const med = (p: Partial<PetMed>): PetMed => ({
  id: "m",
  pet_id: "p",
  name: "Heartworm",
  every_days: 30,
  last_given: "2026-11-20",
  doses_left: null,
  refill_doses: null,
  active: true,
  ...p,
});
const visit = (visit_on: string, reason = "Checkup"): VetVisit => ({
  id: visit_on,
  pet_id: "p",
  visit_on,
  reason,
  notes: null,
  task_id: null,
});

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
    const { upcoming, past } = splitVisits(
      [visit("2026-10-01"), visit("2027-01-05"), visit("2026-12-13"), visit("2026-11-01")],
      "2026-12-13",
    );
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

describe("vet costs", () => {
  const v = (p: Partial<VetVisit>): VetVisit => ({
    id: "v1",
    pet_id: "p",
    visit_on: "2026-11-03",
    reason: "Shots",
    notes: null,
    task_id: null,
    cost: 245,
    transaction_id: null,
    ...p,
  });
  const c = (p: Partial<Charge>): Charge => ({
    id: "t1",
    posted_on: "2026-11-04",
    description: "PET HOSPITAL",
    amount: -245,
    import_key: "rocket:1",
    ...p,
  });

  it("parses costs", () => {
    expect(parseCost("")).toBeNull();
    expect(parseCost("$1,245.50")).toBe(1245.5);
    expect(parseCost("80")).toBe(80);
    expect(parseCost("abc")).toBeUndefined();
    expect(parseCost("12.345")).toBeUndefined();
    expect(parseCost("100000")).toBeUndefined();
  });

  it("totals the year", () => {
    const visits = [
      v({ id: "a", cost: 245 }),
      v({ id: "b", visit_on: "2026-02-01", cost: 80.5 }),
      v({ id: "c", cost: null }),
      v({ id: "d", visit_on: "2025-12-30", cost: 500 }),
    ];
    expect(vetYearTotal(visits, "2026")).toEqual({ total: 325.5, count: 2 });
  });

  it("tells app entries from card charges", () => {
    expect(vetMoneyState(v({}))).toBe("none");
    expect(vetMoneyState(v({ transaction_id: "x", txn: { import_key: "vet:v1", description: "", posted_on: "" } }))).toBe("app");
    expect(vetMoneyState(v({ transaction_id: "x", txn: { import_key: "rocket:9", description: "", posted_on: "" } }))).toBe("card");
  });

  it("finds the matching card charge", () => {
    const charges = [
      c({ id: "far", posted_on: "2026-11-20" }),
      c({ id: "other", amount: -246 }),
      c({ id: "mine", import_key: "vet:v1" }),
      c({ id: "later", posted_on: "2026-11-09" }),
      c({ id: "near" }),
      c({ id: "taken", posted_on: "2026-11-03" }),
    ];
    expect(chargeMatches(v({}), charges, new Set(["taken"])).map((x) => x.id)).toEqual(["near", "later"]);
    expect(chargeMatches(v({ cost: null }), charges, new Set())).toEqual([]);
    expect(
      chargeMatches(v({ transaction_id: "t", txn: { import_key: "rocket:2", description: "", posted_on: "" } }), charges, new Set()),
    ).toEqual([]);
  });

  it("picks a category", () => {
    expect(vetCategory("Hank", ["Pets"])).toBe("Hank");
    expect(vetCategory(null, ["Groceries", "Pet"])).toBe("Pet");
    expect(vetCategory(null, ["Groceries"])).toBe("Pets");
    expect(vetCategory(null, ["Petrol"])).toBe("Pets");
  });
});
