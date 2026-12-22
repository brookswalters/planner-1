import { describe, expect, it } from "vitest";
import { payoff } from "@/lib/money";

const r = { freq: "monthly" as const, day: 22, anchor: null, amount: -81.54, end_on: null };

describe("payoff", () => {
  it("counts payments left and the last date and amount", () => {
    const p = payoff(r, 489.24, "2026-12-22")!;
    expect(p.payments).toBe(6);
    expect(p.last).toBe("2027-05-22");
    expect(p.lastAmount).toBe(81.54);
  });
  it("a partial last payment", () => {
    const p = payoff(r, 200, "2026-12-23")!;
    expect(p.payments).toBe(3);
    expect(p.last).toBe("2027-03-22");
    expect(p.lastAmount).toBe(36.92);
  });
  it("flags an end date that comes too soon", () => {
    expect(payoff({ ...r, end_on: "2027-02-22" }, 489.24, "2026-12-22")!.endsBefore).toBe(true);
  });
  it("every two weeks", () => {
    const p = payoff({ freq: "biweekly", day: null, anchor: "2026-12-26", amount: -50, end_on: null }, 120, "2026-12-22")!;
    expect(p.payments).toBe(3);
    expect(p.last).toBe("2027-01-23");
  });
  it("nothing without a balance or amount", () => {
    expect(payoff(r, 0, "2026-12-22")).toBeNull();
    expect(payoff({ ...r, amount: 0 }, 100, "2026-12-22")).toBeNull();
  });
});
