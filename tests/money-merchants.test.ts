import { describe, expect, it } from "vitest";
import type { Recurring, Txn } from "@/lib/money";
import { applyRules, billName, findSubscriptions, foundMonthly, looksLikeCard, merchantKey, ruleFor, sameMerchant } from "@/lib/money-merchants";

const t = (posted_on: string, description: string, amount: number, category = "Entertainment", id?: string): Txn => ({
  id: id ?? `${posted_on}-${description}`,
  posted_on,
  description,
  amount,
  category,
  account: "USAA Amex …1234",
});
const bill = (name: string, amount: number): Recurring => ({
  id: name,
  name,
  amount,
  kind: "bill",
  freq: "monthly",
  day: 5,
  anchor: null,
  end_on: null,
  category: null,
  autopay: false,
  share: null,
  split_with: null,
  in_forecast: true,
  account_id: null,
  active: true,
});

describe("merchantKey", () => {
  it("drops store numbers, processor prefixes and web bits", () => {
    expect(merchantKey("SQ *BLUE BOTTLE #123 OAKLAND CA")).toBe("blue bottle oakland ca");
    expect(merchantKey("NETFLIX.COM 866-579-7172")).toBe("netflix");
    expect(merchantKey("AMAZON PRIME*2K4L1")).toBe("amazon prime");
    expect(merchantKey("KROGER #0412")).toBe("kroger");
    expect(merchantKey("POS DEBIT 1234")).toBe("");
  });
});

describe("category rules", () => {
  const rules = [
    { key: "kroger", category: "Groceries", not_sub: false },
    { key: "amazon", category: "Shopping", not_sub: false },
    { key: "amazon prime", category: "Subscriptions", not_sub: false },
    { key: "spotify", category: null, not_sub: true },
  ];
  it("uses the longest matching merchant, whole words only", () => {
    expect(ruleFor("KROGER #0412 MADISON", rules)?.category).toBe("Groceries");
    expect(ruleFor("AMAZON PRIME*2K4L1", rules)?.category).toBe("Subscriptions");
    expect(ruleFor("AMAZON MKTPLACE", rules)?.category).toBe("Shopping");
    expect(ruleFor("KROGERS FUEL", rules)).toBeNull();
    expect(ruleFor("SPOTIFY", rules)).toBeNull();
  });
  it("applies to imports but leaves transfers and income alone", () => {
    const out = applyRules([t("2026-12-01", "KROGER #1", -40, "Shopping"), t("2026-12-02", "KROGER REFUND", 10, "Income")], rules);
    expect(out.map((x) => x.category)).toEqual(["Groceries", "Income"]);
  });
  it("finds the past transactions a new rule changes", () => {
    const txns = [t("2026-11-01", "KROGER #1", -40, "Shopping"), t("2026-11-08", "KROGER #2", -30, "Groceries"), t("2026-11-09", "ALDI", -20, "Shopping")];
    expect(sameMerchant(txns, "kroger", "Groceries").map((x) => x.description)).toEqual(["KROGER #1"]);
  });
});

describe("findSubscriptions", () => {
  const today = "2026-12-21";
  it("finds monthly charges, new ones and price increases, and skips what's not one", () => {
    const txns = [
      // Netflix: 3 months, price went up
      t("2026-10-03", "NETFLIX.COM", -15.49),
      t("2026-11-03", "NETFLIX.COM", -15.49),
      t("2026-12-03", "NETFLIX.COM", -17.99),
      // new: started last month
      t("2026-11-15", "SPOTIFY USA", -11.99),
      t("2026-12-15", "SPOTIFY USA", -11.99),
      // groceries every few days: not monthly
      t("2026-12-01", "KROGER #1", -40, "Groceries"),
      t("2026-12-05", "KROGER #2", -60, "Groceries"),
      t("2026-12-12", "KROGER #3", -35, "Groceries"),
      // stopped in August
      t("2026-07-10", "HULU", -7.99),
      t("2026-08-10", "HULU", -7.99),
      // a transfer that repeats
      t("2026-11-01", "TRANSFER TO SAVINGS", -150, "Transfer"),
      t("2026-12-01", "TRANSFER TO SAVINGS", -150, "Transfer"),
      // yearly
      t("2025-12-02", "AMAZON PRIME*AB1", -139, "Shopping"),
      t("2026-12-02", "AMAZON PRIME*CD2", -139, "Shopping"),
      // amounts all over the place
      t("2026-10-20", "UBER EATS", -12),
      t("2026-11-20", "UBER EATS", -64),
    ];
    const { found, changes } = findSubscriptions(txns, [], [], today);
    const keys = found.map((f) => f.key);
    expect(keys).toEqual(["spotify usa", "netflix", "amazon prime"]);
    const nf = found.find((f) => f.key === "netflix")!;
    expect(nf).toMatchObject({ cadence: "monthly", amount: 17.99, previous: 15.49, last: "2026-12-03", next: "2027-01-03", isNew: false });
    expect(found[0].isNew).toBe(true);
    expect(found[2].cadence).toBe("yearly");
    expect(changes).toEqual([]);
    expect(foundMonthly(found)).toBeCloseTo(17.99 + 11.99 + 139 / 12, 2);
  });
  it("leaves out bills you have and waved-off merchants, but reports a bill's new price", () => {
    const txns = [t("2026-10-03", "NETFLIX.COM", -15.49), t("2026-11-03", "NETFLIX.COM", -15.49), t("2026-12-03", "NETFLIX.COM", -17.99), t("2026-11-15", "SPOTIFY", -11.99), t("2026-12-15", "SPOTIFY", -11.99)];
    const { found, changes } = findSubscriptions(txns, [bill("Netflix", -15.49)], [{ key: "spotify", category: null, not_sub: true }], today);
    expect(found).toEqual([]);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ charged: 17.99, on: "2026-12-03" });
    expect(changes[0].bill.name).toBe("Netflix");
  });
  it("doesn't tie a bill to a different product from the same company", () => {
    const txns = [t("2026-11-10", "AMAZON MUSIC", -10.99), t("2026-12-10", "AMAZON MUSIC", -10.99)];
    const { found, changes } = findSubscriptions(txns, [bill("Amazon Prime", -14.99)], [], today);
    expect(found.map((f) => f.key)).toEqual(["amazon music"]);
    expect(changes).toEqual([]);
  });
});

describe("helpers", () => {
  it("names bills and spots cards", () => {
    expect(billName("NETFLIX.COM 866-579")).toBe("Netflix");
    expect(billName("SQ *BLUE BOTTLE #12")).toBe("Blue Bottle");
    expect(looksLikeCard("USAA Amex …1234")).toBe(true);
    expect(looksLikeCard("Associated Checking")).toBe(false);
  });
});
