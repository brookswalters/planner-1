import { describe, expect, it } from "vitest";
import { alertUpdates, daysSince, findAlerts, freshness, lastImport, shouldNudgeImport } from "@/lib/money-alerts";
import { datesInMonth, monthlyCost, nextYearly, perPaycheck, yearlySetAside, type Recurring, type Txn } from "@/lib/money";

const today = "2026-12-21";
let n = 0;
const t = (posted_on: string, description: string, amount: number, extra: Partial<Txn> = {}): Txn => ({
  id: `t${++n}`,
  posted_on,
  description,
  amount,
  category: "Shopping",
  account: "Checking",
  ...extra,
});
const rec = (x: Partial<Recurring>): Recurring => ({
  id: x.name ?? "r",
  name: "Bill",
  amount: -100,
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
  ...x,
});

describe("findAlerts", () => {
  const history = [t("2026-08-01", "Old store", -5), t("2026-09-02", "COFFEE BAR #4", -6), t("2026-10-02", "COFFEE BAR #9", -5.5), t("2026-11-02", "COFFEE BAR", -6.25)];
  it("flags a charge far above the usual", () => {
    const a = findAlerts([...history, t("2026-12-10", "COFFEE BAR #4", -48)], today);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ kind: "higher", usual: 6 });
  });
  it("leaves normal charges, small bumps and stores that always vary alone", () => {
    expect(findAlerts([...history, t("2026-12-10", "COFFEE BAR", -9)], today)).toEqual([]);
    const shop = [t("2026-09-01", "MEGAMART", -12), t("2026-10-01", "MEGAMART", -20), t("2026-11-01", "MEGAMART", -45)];
    expect(findAlerts([...history, ...shop, t("2026-12-10", "MEGAMART", -60)], today)).toEqual([]);
  });
  it("flags the second of two same charges on one day, but not Venmo", () => {
    const a = findAlerts([...history, t("2026-12-15", "STREAMCO", -15.99), t("2026-12-15", "STREAMCO", -15.99)], today);
    expect(a.map((x) => [x.kind, x.txn.posted_on])).toEqual([["double", "2026-12-15"]]);
    expect(findAlerts([...history, t("2026-12-15", "VENMO", -25), t("2026-12-15", "VENMO", -25), t("2026-12-16", "VENMO *JOE", -400)], today)).toEqual([]);
  });
  it("flags a big first charge somewhere new, once there's history", () => {
    expect(findAlerts([...history, t("2026-12-18", "FANCY TV STORE", -640)], today).map((x) => x.kind)).toEqual(["new"]);
    expect(findAlerts([t("2026-12-01", "Old", -5), t("2026-12-18", "FANCY TV STORE", -640)], today)).toEqual([]); // too little history
    expect(findAlerts([...history, t("2026-12-18", "NEW CAFE", -12)], today)).toEqual([]);
  });
  it("skips transfers, income, old charges and ones you said look right", () => {
    expect(findAlerts([...history, t("2026-12-15", "ZELLE", -900, { category: "Transfer" })], today)).toEqual([]);
    expect(findAlerts([...history, t("2026-10-01", "BIG SHOP", -900)], today)).toEqual([]);
    expect(findAlerts([...history, t("2026-12-18", "FANCY TV STORE", -640, { alert_ok: true })], today)).toEqual([]);
  });
  it("lists only the stored flags that need changing", () => {
    const tv = t("2026-12-18", "FANCY TV STORE", -640);
    const cleared = t("2026-12-17", "COFFEE BAR", -6, { alert: "higher" });
    const txns = [...history, tv, cleared];
    const ups = alertUpdates(txns, findAlerts(txns, today), today);
    expect(ups.get("new")).toEqual([tv.id]);
    expect(ups.get(null)).toEqual([cleared.id]);
  });
});

describe("import freshness", () => {
  const txns = [t("2026-12-09", "A", -1, { source: "rocket", created_at: "2026-12-11T15:00:00Z" }), t("2026-12-19", "B", -1, { source: "manual", created_at: "2026-12-19T15:00:00Z" })];
  it("works out the last import from imported rows", () => {
    expect(lastImport(txns)).toEqual({ at: "2026-12-11", through: "2026-12-09" });
    expect(daysSince("2026-12-11", today)).toBe(10);
  });
  it("prefers the remembered import and marks stale things", () => {
    const f = freshness(
      { last_import_at: "2026-12-20T12:00:00Z", last_import_rows: 12, last_import_through: "2026-12-19" },
      txns,
      { as_of: "2026-12-01" },
      [{ as_of: "2026-12-15", balance: 1 }],
      today,
      (d) => d,
    );
    expect(f.map((i) => [i.id, i.stale])).toEqual([
      ["import", false],
      ["checking", true],
      ["accounts", false],
    ]);
    expect(f[0].detail).toBe("yesterday, 12 new · through 2026-12-19");
  });
  it("nudges once a week while stale, unless turned off", () => {
    expect(shouldNudgeImport({ import_remind: true }, "2026-12-11", today)).toBe(true);
    expect(shouldNudgeImport({ import_remind: true }, "2026-12-18", today)).toBe(false);
    expect(shouldNudgeImport({ import_remind: true, import_nudged_on: "2026-12-17" }, "2026-12-01", today)).toBe(false);
    expect(shouldNudgeImport({ import_remind: true, import_nudged_on: "2026-12-14" }, "2026-12-01", today)).toBe(true);
    expect(shouldNudgeImport({ import_remind: false }, "2026-12-01", today)).toBe(false);
    expect(shouldNudgeImport({ import_remind: true }, null, today)).toBe(false);
  });
});

describe("yearly bills", () => {
  const prime = rec({ name: "Prime", freq: "yearly", anchor: "2027-03-14", amount: -139, day: null });
  const reg = rec({ name: "Car registration", freq: "yearly", anchor: "2025-01-05", amount: -96, day: null });
  it("land once a year on their month and day", () => {
    expect(datesInMonth(prime, "2027-03", "2026-12-21")).toEqual(["2027-03-14"]);
    expect(datesInMonth(prime, "2027-04", "2026-12-21")).toEqual([]);
    expect(datesInMonth(reg, "2027-01", "2026-12-21")).toEqual(["2027-01-05"]); // an old anchor still repeats
    expect(nextYearly("2024-02-29", "2027-01-10")).toBe("2027-02-28");
    expect(monthlyCost(prime)).toBeCloseTo(11.58, 2);
  });
  it("adds up to a monthly set-aside, soonest first", () => {
    const y = yearlySetAside([prime, reg, rec({ name: "Rent" })], today);
    expect(y.lines.map((l) => [l.bill.name, l.next, l.months])).toEqual([
      ["Car registration", "2027-01-05", 1],
      ["Prime", "2027-03-14", 3],
    ]);
    expect(y.total).toBe(235);
    expect(y.monthly).toBeCloseTo(19.58, 2);
    expect(perPaycheck(26, [rec({ kind: "income", freq: "biweekly", amount: 2000 })])).toBe(12);
    expect(perPaycheck(26, [rec({ kind: "income", freq: "monthly", amount: 2000 })])).toBe(26);
  });
});
