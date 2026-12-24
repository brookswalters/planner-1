import { describe, expect, it } from "vitest";
import { afford, budgetFrom } from "@/lib/afford";
import type { Recurring } from "@/lib/money";

const R = (o: Partial<Recurring>): Recurring =>
  ({ id: o.name, name: "x", amount: -100, kind: "bill", freq: "monthly", day: 1, anchor: null, end_on: null, category: null, autopay: false, share: null, split_with: null, in_forecast: true, account_id: null, active: true, ...o }) as Recurring;

describe("rent check", () => {
  const b = budgetFrom([
    R({ name: "Paycheck", kind: "income", amount: 1500, freq: "biweekly" }),
    R({ name: "Rent", amount: -900 }),
    R({ name: "Lease", category: "Rent", amount: -50 }),
    R({ name: "Phone", amount: -80 }),
    R({ name: "Old bill", amount: -500, active: false }),
    R({ name: "To savings", kind: "savings", amount: -200 }),
  ]);
  it("budget from bills: biweekly pay, current rent split out, stopped bills skipped", () => {
    expect(b).toEqual({ income: 3250, bills: 80, rentNow: 950, savings: 200 });
  });
  it("your share, what's left and the level", () => {
    expect(afford(b, 1600, 50)).toEqual({ yours: 800, left: 2170, pct: 25, level: "ok" });
    expect(afford(b, 1600, 100)?.level).toBe("tight");
    expect(afford(b, 3200, 100)?.level).toBe("short");
    expect(afford({ income: 0, bills: 0, rentNow: 0, savings: 0 }, 1000, 50)).toBeNull();
  });
});
