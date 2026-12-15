import { describe, expect, it } from "vitest";
import {
  DEFAULTS,
  checklistProgress,
  downProgress,
  maxPriceFor,
  monthlyCost,
  parseAmount,
  perSqft,
  priceChange,
  principalAndInterest,
  short,
  type Step,
} from "@/lib/house";

describe("house math", () => {
  it("principal and interest matches the standard formula", () => {
    // $280,000 at 6.5% for 30 years ≈ $1,769.79
    expect(principalAndInterest(280_000, 6.5, 30)).toBeCloseTo(1769.79, 1);
    expect(principalAndInterest(120_000, 0, 10)).toBe(1000);
    expect(principalAndInterest(0, 6.5, 30)).toBe(0);
  });

  it("monthly cost adds tax, insurance, PMI and HOA", () => {
    const c = monthlyCost(300_000, { ...DEFAULTS, down_payment: 30_000 }, { hoa_month: 50 });
    expect(c.loan).toBe(270_000);
    expect(c.pi).toBe(1707);
    expect(c.tax).toBe(450); // 1.8% / 12
    expect(c.pmi).toBe(135); // 10% down → 0.6% of the loan / 12
    expect(c.total).toBe(1707 + 450 + 125 + 135 + 50);
    expect(c.cashToClose).toBe(30_000 + 9_000);
    expect(c.downPct).toBe(10);
  });

  it("no PMI at 20% down; listing tax wins; 10% assumed with no plan", () => {
    expect(monthlyCost(300_000, { ...DEFAULTS, down_payment: 60_000 }).pmi).toBe(0);
    expect(monthlyCost(300_000, DEFAULTS, { tax_year: 4_800 }).tax).toBe(400);
    const c = monthlyCost(300_000, DEFAULTS);
    expect(c.down).toBe(30_000);
    expect(c.assumedDown).toBe(true);
    expect(monthlyCost(50_000, { ...DEFAULTS, down_payment: 80_000 }).loan).toBe(0);
  });

  it("finds the price a monthly budget buys", () => {
    const a = { ...DEFAULTS, down_payment: 40_000 };
    const p = maxPriceFor(2_000, a);
    expect(monthlyCost(p, a).total).toBeLessThanOrEqual(2_000);
    expect(monthlyCost(p + 2_000, a).total).toBeGreaterThan(2_000);
    expect(p % 1000).toBe(0);
    expect(maxPriceFor(0, a)).toBe(0);
  });

  it("price history", () => {
    expect(priceChange([{ listing_id: "l", price: 350_000, seen_on: "2026-12-01" }])).toBeNull();
    const c = priceChange([
      { listing_id: "l", price: 340_000, seen_on: "2026-12-09" },
      { listing_id: "l", price: 350_000, seen_on: "2026-12-01" },
      { listing_id: "l", price: 335_000, seen_on: "2026-12-14" },
    ]);
    expect(c).toMatchObject({ last: -5_000, lastOn: "2026-12-14", total: -15_000, since: "2026-12-01" });
  });

  it("parses amounts", () => {
    expect(parseAmount("$349,900")).toBe(349_900);
    expect(parseAmount("350k")).toBe(350_000);
    expect(parseAmount("$1.2M")).toBe(1_200_000);
    expect(parseAmount("2.5")).toBe(2.5);
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("abc")).toBeUndefined();
    expect(parseAmount("-5")).toBeUndefined();
  });

  it("formats and small helpers", () => {
    expect(short(349_900)).toBe("$350k");
    expect(short(1_250_000)).toBe("$1.25M");
    expect(short(2_000_000)).toBe("$2M");
    expect(perSqft({ price: 300_000, sqft: 1500 })).toBe(200);
    expect(perSqft({ price: 300_000, sqft: null })).toBeNull();
    expect(downProgress(10_000, 40_000)).toEqual({ have: 10_000, target: 40_000, pct: 25, left: 30_000 });
    expect(downProgress(50_000, 40_000)?.pct).toBe(100);
    expect(downProgress(5, null)).toBeNull();
  });

  it("checklist progress and current stage", () => {
    const st = (stage: Step["stage"], done: boolean): Step => ({
      id: Math.random() + "",
      stage,
      title: "x",
      note: null,
      due_on: null,
      done,
      done_at: null,
      sort: 0,
    });
    const p = checklistProgress([st("ready", true), st("ready", true), st("shop", false), st("offer", false)]);
    expect(p.current).toBe("shop");
    expect(p.done).toBe(2);
    expect(p.by.find((b) => b.id === "ready")).toMatchObject({ done: 2, total: 2 });
  });
});
