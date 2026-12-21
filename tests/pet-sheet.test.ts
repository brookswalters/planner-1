import { describe, expect, it } from "vitest";
import { cleanInfo, EMPTY_INFO, filledParts, latestWeight, sheetMeds, sheetShots } from "@/lib/pet-sheet";
import type { PetMed } from "@/lib/hank";
import type { PetShot } from "@/lib/pet-shots";

const med = (o: Partial<PetMed>): PetMed => ({ id: "m", pet_id: "p", name: "Heartworm", every_days: 30, last_given: "2027-01-01", doses_left: null, refill_doses: null, active: true, ...o });
const shot = (o: Partial<PetShot>): PetShot => ({ id: "s", pet_id: "p", name: "Rabies", every_months: 12, last_on: null, due_on: null, notes: null, ...o });

describe("pet sheet", () => {
  it("lists active meds with the next dose", () => {
    expect(sheetMeds([med({}), med({ name: "Old", active: false }), med({ name: "New one", last_given: null, every_days: 1 })])).toEqual([
      { name: "Heartworm", how: "Monthly", next: "2027-01-31" },
      { name: "New one", how: "Daily", next: null },
    ]);
  });
  it("lists vaccines with dates, soonest due first, skipping ones with none", () => {
    const rows = sheetShots([shot({ name: "Exam", last_on: "2026-06-01" }), shot({ last_on: "2026-01-05", due_on: "2027-01-28" }), shot({ name: "License" })]);
    expect(rows.map((r) => `${r.name}|${r.last}|${r.next}`)).toEqual(["Rabies|2026-01-05|2027-01-28", "Exam|2026-06-01|2027-06-01"]);
  });
  it("knows which parts have something to show", () => {
    const parts = filledParts({ info: { ...EMPTY_INFO, vet_phone: "555-0100" }, items: [], meds: [med({})], shots: [shot({})], weights: [] });
    expect([...parts].sort()).toEqual(["contacts", "meds"]);
    expect(filledParts({ info: EMPTY_INFO, items: [{ label: "Walk" }], meds: [], shots: [], weights: [{ id: "w", pet_id: "p", day: "2027-01-01", lbs: 50 }] })).toEqual(new Set(["feeding", "weight"]));
  });
  it("picks the latest weight and cleans blank fields", () => {
    expect(latestWeight([{ id: "a", pet_id: "p", day: "2026-01-01", lbs: 40 }, { id: "b", pet_id: "p", day: "2026-06-01", lbs: 44 }])?.lbs).toBe(44);
    expect(cleanInfo({ ...EMPTY_INFO, microchip: "  985 ", feeding: "   " })).toMatchObject({ microchip: "985", feeding: null });
  });
});
