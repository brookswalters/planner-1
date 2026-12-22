import { describe, expect, it } from "vitest";
import { fillMonth, hasRange, monthlyCost, planEntries, plannedAmount, rangeLabel, variesSpread, type Entry, type Recurring } from "@/lib/money";

const R = (o: Partial<Recurring>): Recurring =>
  ({ id: "r", name: "Card", amount: 0, kind: "card", freq: "monthly", day: 3, anchor: null, end_on: null, category: null, autopay: false, share: null, split_with: null, in_forecast: true, account_id: null, active: true, ...o }) as Recurring;
const E = (o: Partial<Entry>): Entry =>
  ({ id: "e", recurring_id: "r", account_id: null, on_date: "2027-01-03", name: "Card", amount: -450, kind: "card", note: null, done: false, cleared_on: null, settled: false, created_at: "", amount_low: 200, amount_high: 450, estimated: true, ...o }) as Entry;

describe("bills that vary", () => {
  it("knows a range", () => {
    expect(hasRange(R({ amount_low: 200, amount_high: 450 }))).toBe(true);
    expect(hasRange(R({}))).toBe(false);
    expect(hasRange(R({ amount: -50, amount_high: 450 }))).toBe(false);
  });
  it("fill in month lands an estimate at the high end", () => {
    const [d] = fillMonth([R({ amount_low: 200, amount_high: 450 })], [], "2027-01", "2026-12-22");
    expect(d).toMatchObject({ amount: -450, amount_low: 200, amount_high: 450, estimated: true });
    const [plain] = fillMonth([R({ id: "x", name: "Rent", amount: -900, kind: "bill" })], [], "2027-01", "2026-12-22");
    expect(plain).toMatchObject({ estimated: false, amount_low: null, amount_high: null });
  });
  it("plans at the chosen end", () => {
    expect(plannedAmount(E({}), "high")).toBe(-450);
    expect(plannedAmount(E({}), "mid")).toBe(-325);
    expect(plannedAmount(E({}), "low")).toBe(-200);
    expect(plannedAmount(E({ estimated: false, amount: -312.4 }), "low")).toBe(-312.4);
    expect(planEntries([E({})], "low")[0].amount).toBe(-200);
  });
  it("how much it could swing", () => {
    const list = [E({}), E({ id: "f", amount_low: 0, amount_high: 100 }), E({ id: "g", done: true })];
    expect(variesSpread(list, "high")).toEqual({ count: 2, better: 350, worse: 0 });
    expect(variesSpread(list, "mid")).toEqual({ count: 2, better: 175, worse: 175 });
  });
  it("counts the middle a month", () => expect(monthlyCost(R({ amount_low: 200, amount_high: 450 }))).toBe(325));
  it("labels", () => expect(rangeLabel(200, 1450.5)).toBe("$200–$1,450.50"));
});
