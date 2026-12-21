import { describe, expect, it } from "vitest";
import { importKeyBase, nearMatches, type Txn } from "@/lib/money";

const t = (posted_on: string, amount: number, description = "Shop", account: string | null = "Card …1234"): Txn => {
  const x: Txn = { posted_on, amount, description, category: "Other", account };
  x.import_key = `${importKeyBase(x)}#1`;
  return x;
};

describe("nearMatches", () => {
  it("catches a pending charge that posted a few days later", () => {
    const have = [t("2026-12-10", -42.5, "AMZN PENDING")];
    const m = nearMatches([t("2026-12-12", -42.5, "Amazon")], have);
    expect(m.get(0)?.description).toBe("AMZN PENDING");
  });
  it("ignores other cards, other amounts and dates too far off", () => {
    const have = [t("2026-12-10", -42.5)];
    expect(nearMatches([t("2026-12-11", -42.5, "Shop", "Other …9999")], have).size).toBe(0);
    expect(nearMatches([t("2026-12-11", -42.51)], have).size).toBe(0);
    expect(nearMatches([t("2026-12-14", -42.5)], have).size).toBe(0);
    expect(nearMatches([t("2026-12-13", -42.5)], have).size).toBe(1);
  });
  it("doesn't use a saved one that's also in this file", () => {
    const coffee1 = t("2026-12-10", -5, "Coffee");
    const coffee2 = t("2026-12-11", -5, "Coffee");
    // Overlapping export: the Dec 10 coffee is in the file too, so the Dec 11 one is new.
    expect(nearMatches([coffee1, coffee2], [coffee1]).has(1)).toBe(false);
  });
  it("matches each saved one once, closest date first", () => {
    const have = [t("2026-12-10", -20, "Gas")];
    const m = nearMatches([t("2026-12-13", -20, "Gas A"), t("2026-12-11", -20, "Gas B")], have);
    expect([...m.keys()]).toEqual([1]);
  });
  it("skips rows already flagged", () => {
    expect(nearMatches([t("2026-12-11", -9)], [t("2026-12-10", -9)], new Set([0])).size).toBe(0);
  });
});
