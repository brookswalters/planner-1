import { describe, expect, it } from "vitest";
import { balanceSeries, bookViews, sameBook, sizesFrom, totalInBooks, type BalanceRow } from "@/lib/books";
import type { PickRow } from "@/lib/sports";

let n = 0;
const bal = (book: string, balance: number, as_of: string, created_at = `${as_of}T12:00:00Z`): BalanceRow => ({ id: `b${++n}`, book, balance, as_of, created_at });
const pick = (p: Partial<PickRow>): PickRow =>
  ({ id: `p${++n}`, placed_on: "2026-12-20", event: "E", pick: "P", kind: "straight", odds: -110, stake: 20, result: "pending", payout: null, book: "Alpha", sport: "NFL", funding: "cash", live: false, ...p }) as PickRow;

describe("books", () => {
  it("matches names ignoring case and spaces", () => {
    expect(sameBook(" alpha ", "Alpha")).toBe(true);
    expect(sameBook("", "")).toBe(false);
  });

  it("latest balance per app, change from the one before, open picks, biggest first", () => {
    const balances = [bal("Alpha", 300, "2026-12-01"), bal("Alpha", 340, "2026-12-20"), bal("Beta", 500, "2026-12-10"), bal("alpha", 320, "2026-12-20", "2026-12-20T08:00:00Z")];
    const picks = [pick({}), pick({ funding: "bonus" }), pick({ book: "Gamma" }), pick({ result: "won", payout: 38.18, placed_on: "2026-12-21" }), pick({ result: "lost", placed_on: "2026-12-19" })];
    const v = bookViews(balances, picks);
    expect(v.map((x) => x.book)).toEqual(["Beta", "Alpha", "Gamma"]);
    const a = v[1];
    expect(a.balance).toBe(340);
    expect(a.change).toBe(20); // vs the earlier update the same day
    expect(a.open).toBe(2);
    expect(a.out).toBe(20); // bonus stakes aren't your money
    expect(a.sinceUpdate).toBe(18.18); // the win after the update; the loss before it is already in the balance
    expect(v[2].balance).toBeNull();
    expect(totalInBooks(v)).toBe(840);
    expect(totalInBooks(bookViews([], picks))).toBeNull();
  });

  it("balance over time, per app and summed across apps", () => {
    const balances = [bal("Alpha", 300, "2026-12-01"), bal("Beta", 500, "2026-12-10"), bal("Alpha", 340, "2026-12-20")];
    expect(balanceSeries(balances, "alpha")).toEqual([
      { date: "2026-12-01", value: 300 },
      { date: "2026-12-20", value: 340 },
    ]);
    // Starts once every app has a balance: adding Beta isn't money won.
    expect(balanceSeries(balances)).toEqual([
      { date: "2026-12-10", value: 800 },
      { date: "2026-12-20", value: 840 },
    ]);
  });

  it("bet sizes from a balance", () => {
    expect(sizesFrom(500, 2)).toEqual({ unit: 10, sizes: [10, 20, 30] });
    expect(sizesFrom(10000, 2)).toEqual({ unit: 200, sizes: [200, 400, 600] });
    expect(sizesFrom(333, 1).sizes).toEqual([3, 7, 10]);
  });
});
