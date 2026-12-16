import { describe, expect, it } from "vitest";
import { costSummary, everyLabel, isCarBill, itemState, milesNow, type Car, type CarItem, type CarLog } from "@/lib/car";

const car: Car = { id: "c", name: "Civic", year: 2019, make: "Honda", model: "Civic", miles: 40000, miles_on: "2026-10-16", miles_per_month: 1000, registration_due: null, inspection_due: null, insurance_renews: null, insurance_months: 6, notes: null, active: true, sort: 0 };
const item = (o: Partial<CarItem>): CarItem => ({ id: "i", car_id: "c", name: "Oil", every_miles: null, every_months: null, last_done: null, last_miles: null, sort: 0, ...o });

describe("car", () => {
  it("estimates miles like the database does", () => {
    expect(milesNow(car, "2026-12-16")).toBe(42004);
    expect(milesNow({ ...car, miles: null }, "2026-12-16")).toBeNull();
  });
  it("due by miles or by time, whichever comes first (same rules as car_due_tasks)", () => {
    const today = "2026-12-16";
    expect(itemState(item({ every_miles: 5000, every_months: 6, last_done: "2026-09-01", last_miles: 37500 }), car, today)).toMatchObject({ state: "due", milesLeft: 496, dueOn: "2027-03-01" });
    expect(itemState(item({ every_miles: 7500, last_done: "2026-09-01", last_miles: 37500 }), car, today)).toMatchObject({ state: "ok", milesLeft: 2996 });
    expect(itemState(item({ every_months: 12, last_done: "2026-01-20" }), car, today)).toMatchObject({ state: "soon", dueOn: "2027-01-20" });
    expect(itemState(item({ every_months: 12 }), car, today).state).toBe("due"); // never done, time schedule
    expect(itemState(item({ every_miles: 30000 }), car, today).state).toBe("unknown");
    expect(itemState(item({ every_miles: 5000, every_months: 6, last_done: "2026-05-01", last_miles: 42000 }), car, today).label).toBe("Due 45 days late");
    expect(itemState(item({ every_miles: 7500, every_months: 24, last_done: "2026-09-01", last_miles: 37500 }), car, today).label).toBe("Next in 2,996 mi or in 21 mo");
    expect(itemState(item({ every_months: 6, last_done: "2026-05-01" }), car, today).label).toBe("Due 45 days late");
  });
  it("labels and costs", () => {
    expect(everyLabel({ every_miles: 5000, every_months: 6 })).toBe("Every 5,000 mi or 6 mo");
    expect(everyLabel({ every_miles: null, every_months: 24 })).toBe("Every 2 yr");
    const L = (day: string, kind: CarLog["kind"], cost: number | null): CarLog => ({ id: day + kind, car_id: "c", item_id: null, day, kind, title: "x", cost, miles: null, notes: null });
    const s = costSummary([L("2026-12-01", "gas", 40.5), L("2026-03-01", "repair", 600), L("2025-12-20", "service", 80), L("2025-06-01", "gas", 30), L("2026-12-02", "wash", null)], "2026-12-16");
    expect(s.year).toBe(640.5);
    expect(s.last12).toBe(720.5);
    expect(s.byKind.get("repair")).toBe(600);
  });
  it("finds car bills in Money", () => {
    expect(isCarBill({ name: "Car payment", category: null })).toBe(true);
    expect(isCarBill({ name: "GEICO", category: "Insurance" })).toBe(true);
    expect(isCarBill({ name: "Health insurance", category: "Insurance" })).toBe(false);
    expect(isCarBill({ name: "Netflix", category: "Fun" })).toBe(false);
  });
});
