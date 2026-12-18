import { describe, expect, it } from "vitest";
import { validateDrafts, cleanGroceries, eraseList } from "@/lib/claude";

describe("validateDrafts", () => {
  it("keeps good tasks, normalizes times, and drops bad ones", () => {
    const out = validateDrafts(
      [
        {
          title: "Fix WMS pick-ticket SSRS report",
          area: "work",
          priority: 1,
          duration_min: 60,
          plan_date: "2026-12-12",
          start_at: "2026-12-12T14:00:00-06:00",
          due_at: null,
          notes: null,
        },
        { title: "", area: "work", priority: 2, duration_min: null, plan_date: "2026-12-12", start_at: null, due_at: null, notes: null },
        { title: "Walk Hank", area: "nope", priority: 2, duration_min: 30, plan_date: "2026-12-12", start_at: null, due_at: null, notes: null },
        { title: "Pay card", area: "money", priority: 9, duration_min: 2, plan_date: "2026-12-10", start_at: "after lunch", due_at: null, notes: "" },
      ],
      "2026-12-12",
    );
    expect(out).toHaveLength(2);
    expect(out[0].start_at).toBe("2026-12-12T20:00:00.000Z");
    expect(out[1]).toMatchObject({ title: "Pay card", priority: 2, duration_min: null, start_at: null, notes: null, plan_date: "2026-12-12" });
  });
});

describe("cleanGroceries", () => {
  it("trims, drops repeats and blanks", () => {
    expect(cleanGroceries([" ketchup ", "Ketchup", "", "paper  towels", 3])).toEqual(["ketchup", "paper towels"]);
  });
});

describe("eraseList", () => {
  it("keeps only real finished titles, in their own words, once each", () => {
    const done = [{ title: "Call the dentist" }, { title: "Return library books" }];
    expect(eraseList([" call the DENTIST", "Call the dentist", "Made up task", 7], done)).toEqual(["Call the dentist"]);
    expect(eraseList([], done)).toEqual([]);
  });
});
