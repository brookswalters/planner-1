import { describe, expect, it } from "vitest";
import { candidates, chargeMatches, checkup, checkupMonths } from "@/lib/bill-checkup";
import type { Recurring, Txn } from "@/lib/money";

const B = (o: Partial<Recurring>): Recurring =>
  ({ id: o.name, name: "x", amount: -50, kind: "bill", freq: "monthly", day: 10, anchor: null, end_on: null, category: null, autopay: false, share: null, split_with: null, in_forecast: true, account_id: null, active: true, ...o }) as Recurring;
const T = (posted_on: string, description: string, amount: number, o: Partial<Txn> = {}): Txn => ({ posted_on, description, amount, category: "Bills", account: "Checking", ...o });

describe("bills checkup", () => {
  const bills = [
    B({ name: "Streamflix", amount: -15.49, day: 3 }),
    B({ name: "City Water", amount: 0, amount_low: 40, amount_high: 70, day: 12 }),
    B({ name: "Gym", amount: -30, day: 5 }),
    B({ name: "Phone", amount: -80, day: 20 }),
    B({ name: "Car payment (family)", amount: -350, day: 15, match_key: "auto finance" }),
    B({ name: "Paycheck", amount: 1500, kind: "income", day: 1 }),
    B({ name: "Old thing", amount: -10, day: 8, match_key: "-" }),
    B({ name: "DraftKings", amount: -20, day: 2 }),
    B({ name: "Insurance", amount: -120, day: 28 }),
  ];
  const txns = [
    T("2027-01-03", "STREAMFLIX.COM 866", -17.99),
    T("2027-01-13", "CITY WATER UTIL", -64.2),
    T("2027-01-05", "GYM CLUB #12", -30),
    T("2027-01-06", "GYM CLUB #12", -30),
    T("2027-01-15", "ACME AUTO FINANCE PMT", -350),
    T("2027-01-02", "EMPLOYER PAYROLL", 1500, { category: "Income" }),
  ];
  const rows = checkup(bills, txns, "2027-01", "2027-01-24");
  const by = Object.fromEntries(rows.map((r) => [r.bill.name, r]));
  it("statuses", () => {
    expect(by.Streamflix.status).toBe("higher");
    expect(by["City Water"].status).toBe("ok");
    expect(by.Gym.status).toBe("double");
    expect(by.Phone.status).toBe("missing");
    expect(by["Car payment (family)"].status).toBe("ok");
    expect(by.Insurance.status).toBe("later");
  });
  it("skips left-out bills and private ones; problems first", () => {
    expect(by["Old thing"]).toBeUndefined();
    expect(by.DraftKings).toBeUndefined();
    expect(rows[0].status).toBe("double");
    expect(rows.at(-1)!.status).toBe("later");
  });
  it("paycheck not matched by name is missing until matched", () => {
    expect(by.Paycheck.status).toBe("missing");
    const fixed = checkup([B({ name: "Paycheck", amount: 1500, kind: "income", day: 1, match_key: "employer payroll" })], txns, "2027-01", "2027-01-24");
    expect(fixed[0].status).toBe("ok");
  });
  it("matching and candidates", () => {
    expect(chargeMatches({ name: "Streamflix" }, { description: "STREAMFLIX.COM 866" })).toBe(true);
    expect(chargeMatches({ name: "Phone" }, { description: "GYM CLUB" })).toBe(false);
    const c = candidates(B({ name: "Phone", amount: -80 }), [...txns, T("2027-01-20", "WIRELESS CO", -79.5)], "2027-01");
    expect(c[0].description).toBe("WIRELESS CO");
    expect(c.filter((t) => t.description.startsWith("GYM")).length).toBe(1);
    expect(checkupMonths("2027-01-24")).toEqual(["2027-01", "2026-12", "2026-11"]);
  });
});
