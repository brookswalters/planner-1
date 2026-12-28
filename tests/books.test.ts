import { describe, expect, it } from "vitest";
import { balanceSeries, bookTimeline, bookViews, byBook, nextDow, tabStatus, tabTotals, safeUrl, sameBook, sizesFrom, totalInBooks, type BalanceRow, type MoveRow } from "@/lib/books";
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

const mv = (book: string, kind: "deposit" | "withdraw", amount: number, on_date: string): MoveRow => ({ id: `m${++n}`, book, kind, amount, on_date, note: null, created_at: `${on_date}T13:00:00Z` });

describe("sportsbooks", () => {
  it("splits a balance change into money moved and what betting did", () => {
    const balances = [bal("Alpha", 300, "2026-12-01"), { ...bal("Alpha", 450, "2026-12-20"), bonus: 50 }];
    const moves = [mv("alpha", "deposit", 200, "2026-12-05"), mv("Alpha", "withdraw", 20, "2026-12-10"), mv("Alpha", "deposit", 100, "2026-12-01")];
    const [a] = bookViews(balances, [], moves);
    expect(a.change).toBe(150);
    expect(a.moved).toBe(180); // the deposit on the first update's day is already in it
    expect(a.result).toBe(-30);
    expect(a.bonus).toBe(50);
    expect(a.deposited).toBe(300);
    expect(a.withdrawn).toBe(20);
  });

  it("books you set up show with their link and hidden flag, even with no balance", () => {
    const v = bookViews([], [], [], [{ id: "x", name: "Beta", url: "beta.example.com", hidden: true }]);
    expect(v).toHaveLength(1);
    expect(v[0].url).toBe("https://beta.example.com/");
    expect(v[0].hidden).toBe(true);
  });

  it("only opens https links", () => {
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("http://x.com")).toBeNull();
    expect(safeUrl("localhost")).toBeNull();
    expect(safeUrl("https://a.example.com/x")).toBe("https://a.example.com/x");
    expect(safeUrl("")).toBeNull();
  });

  it("a book's timeline, newest first", () => {
    const t = bookTimeline([bal("Alpha", 300, "2026-12-01"), bal("Beta", 1, "2026-12-02")], [mv("Alpha", "deposit", 50, "2026-12-03")], "alpha");
    expect(t.map((e) => e.kind)).toEqual(["move", "balance"]);
  });

  it("net and record per book", () => {
    const rows = byBook([pick({ result: "won", payout: 38 }), pick({ result: "lost", book: "Beta" }), pick({ result: "lost", book: null }), pick({})]);
    expect(rows).toEqual([
      { book: "Alpha", net: 18, won: 1, lost: 0, count: 1 },
      { book: "Beta", net: -20, won: 0, lost: 1, count: 1 },
      { book: "No book", net: -20, won: 0, lost: 1, count: 1 },
    ]);
  });
});

describe("tabs", () => {
  it("next square-up day, today included", () => {
    expect(nextDow("2026-12-28", 2)).toBe("2026-12-29"); // Monday → Tuesday
    expect(nextDow("2026-12-29", 2)).toBe("2026-12-29");
    expect(nextDow("2026-12-30", 2)).toBe("2027-01-05");
  });
  it("pay in, collect or carry over by the amount", () => {
    const t = (balance: number, sinceUpdate = 0) => tabStatus({ balance, sinceUpdate, settleDow: 2, settleAt: 100 }, "2026-12-28");
    expect(t(-180)).toMatchObject({ action: "pay", amount: 180, day: "2026-12-29", isToday: false });
    expect(t(-60, -50)).toMatchObject({ action: "pay", amount: 110, now: -110 });
    expect(t(240)).toMatchObject({ action: "collect", amount: 240 });
    expect(t(80)).toMatchObject({ action: "carry", amount: 80 });
    expect(t(-99.99)).toMatchObject({ action: "carry" });
    expect(t(0).action).toBe("carry");
  });
  it("tabs stay out of the total and add up on their own", () => {
    const books = [{ id: "t", name: "Tabby", url: null, hidden: false, tab: true, settle_dow: 2, settle_at: 100 }];
    const v = bookViews([bal("Tabby", -180, "2026-12-20"), bal("Alpha", 300, "2026-12-20")], [], [], books);
    expect(v.find((x) => x.book === "Tabby")!.tab).toBe(true);
    expect(totalInBooks(v)).toBe(300);
    expect(tabTotals(v, "2026-12-28")).toEqual({ count: 1, owe: 180, owed: 0 });
  });
});

describe("tab limit", () => {
  it("what's left to bet: the limit, less what you're down, less open bets (free play bets don't use it)", () => {
    const base = { balance: -31, sinceUpdate: 0, settleDow: 2, settleAt: 100 };
    expect(tabStatus({ ...base, creditLimit: 300, out: 20 }, "2026-12-28").left).toBe(249);
    expect(tabStatus({ ...base, balance: 40, creditLimit: 300, out: 0 }, "2026-12-28").left).toBe(340);
    expect(tabStatus({ ...base, balance: -290, creditLimit: 300, out: 20 }, "2026-12-28").left).toBe(-10);
    expect(tabStatus(base, "2026-12-28").left).toBeNull();
  });
});
