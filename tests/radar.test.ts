import { describe, expect, it } from "vitest";
import type { Car, CarItem } from "@/lib/car";
import type { Recurring } from "@/lib/money";
import { nextBillDay, radarItems, radarSum } from "@/lib/radar";

const T = "2026-12-16";
const bill = (o: Partial<Recurring>): Recurring => ({
  id: "r",
  name: "Rent",
  amount: -1200,
  kind: "bill",
  freq: "monthly",
  day: 1,
  anchor: null,
  end_on: null,
  category: null,
  autopay: false,
  share: null,
  split_with: null,
  in_forecast: true,
  account_id: null,
  active: true,
  ...o,
});
const car: Car = {
  id: "c",
  name: "Civic",
  year: null,
  make: null,
  model: null,
  miles: null,
  miles_on: null,
  miles_per_month: 1000,
  registration_due: "2027-01-05",
  inspection_due: "2027-06-01",
  insurance_renews: "2026-12-10",
  insurance_months: 6,
  notes: null,
  active: true,
  sort: 0,
};
const empty = { recurring: [], cars: [], carItems: [] as CarItem[], meds: [], petMeds: [], pets: [] };

describe("bill & renewal radar", () => {
  it("finds the next bill day, rolling into next month and clamping short months", () => {
    expect(nextBillDay(bill({ day: 1 }), T)).toBe("2027-01-01");
    expect(nextBillDay(bill({ day: 20 }), T)).toBe("2026-12-20");
    expect(nextBillDay(bill({ day: 31 }), "2027-02-10")).toBe("2027-02-28");
    expect(nextBillDay(bill({ freq: "biweekly", anchor: "2026-12-04" }), T)).toBe("2026-12-18");
    expect(nextBillDay(bill({ day: 1, end_on: "2026-12-31" }), T)).toBe(null);
  });

  it("gathers bills, subscriptions, car dates, refills and monthly pet meds", () => {
    const items = radarItems(
      {
        ...empty,
        recurring: [
          bill({ id: "rent", day: 1 }),
          bill({ id: "tv", name: "Streaming", amount: -16, day: 20, in_forecast: false }),
          bill({ id: "pay", name: "Paycheck", kind: "income", day: 20 }),
          bill({ id: "far", name: "Far", day: 15 }), // Jan 15: the last day in the window
        ],
        cars: [car],
        meds: [
          { id: "m1", name: "Allergy pills", every_days: 1, doses_left: 8, refill_at: 5, active: true },
          { id: "m2", name: "Untracked", every_days: 1, doses_left: null, refill_at: 5, active: true },
        ],
        pets: [{ id: "p", name: "Rex" }],
        petMeds: [
          { id: "pm", pet_id: "p", name: "Heartworm", every_days: 30, last_given: "2026-11-25", doses_left: 1, refill_doses: 6, active: true },
          { id: "pd", pet_id: "p", name: "Daily", every_days: 1, last_given: T, doses_left: null, refill_doses: null, active: true },
        ],
      },
      T,
    );
    const keys = items.map((i) => `${i.day} ${i.kind} ${i.title}`);
    expect(keys).toEqual([
      "2026-12-16 car Civic insurance renews",
      "2026-12-16 pet Refill Rex's Heartworm",
      "2026-12-19 refill Refill Allergy pills",
      "2026-12-20 subscription Streaming",
      "2026-12-25 pet Rex: Heartworm",
      "2027-01-01 bill Rent",
      "2027-01-05 car Civic registration",
      "2027-01-15 bill Far",
    ]);
    expect(items[0].note).toBe("Was due 2026-12-10");
    expect(radarSum(items, T, 7)).toEqual({ count: 4, dollars: 16 });
  });

  it("adds documents running out, with IDs months ahead on the full list only", () => {
    const docs = [
      { id: "w", kind: "warranty" as const, title: "Dishwasher", expires_on: "2027-01-02" },
      { id: "p", kind: "id" as const, title: "Passport", expires_on: "2027-03-01" },
      { id: "old", kind: "warranty" as const, title: "Old TV", expires_on: "2026-01-01" },
    ];
    expect(radarItems({ ...empty, docs }, T).map((i) => i.title)).toEqual(["Dishwasher", "Passport"]);
    expect(radarItems({ ...empty, docs }, T, 7)).toEqual([]);
  });
});
