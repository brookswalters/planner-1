import { describe, expect, it } from "vitest";
import { costOf, dollars, featureLabel, limitState, priceOf, summarize, tokens, totalCost, type UsageRow } from "@/lib/claude-usage";

const row = (p: Partial<UsageRow>): UsageRow => ({
  at: "2026-12-21T15:00:00Z",
  feature: "brain_dump",
  model: "claude-sonnet-5-5",
  input_tokens: 0,
  output_tokens: 0,
  cache_read_tokens: 0,
  cache_write_tokens: 0,
  ...p,
});
const dayOf = (iso: string) => iso.slice(0, 10);

describe("claude usage", () => {
  it("prices by model, cache reads at a tenth and writes at 1.25x", () => {
    expect(priceOf("claude-opus-5-5")).toEqual({ input: 4, output: 20 });
    expect(priceOf("claude-opus-5")).toEqual({ input: 5, output: 25 });
    expect(priceOf("claude-haiku-5-5")).toEqual({ input: 0.1, output: 0.5 });
    expect(priceOf("gpt-x")).toBeNull();
    expect(costOf(row({ input_tokens: 1_000_000, output_tokens: 100_000 }))).toBeCloseTo(3);
    expect(costOf(row({ cache_read_tokens: 1_000_000, cache_write_tokens: 1_000_000 }))).toBeCloseTo(0.2 + 2.5);
    expect(costOf(row({ model: "mystery", input_tokens: 5 }))).toBeNull();
  });

  it("totals today and this month, by feature, and the last 14 days", () => {
    const rows = [
      row({ input_tokens: 1000, output_tokens: 500 }),
      row({ feature: "calendar_shot", input_tokens: 4000, output_tokens: 1000, at: "2026-12-03T10:00:00Z" }),
      row({ feature: "brain_dump", input_tokens: 2000, at: "2026-11-30T10:00:00Z" }),
      row({ feature: "meals", model: "mystery", input_tokens: 10 }),
    ];
    const s = summarize(rows, "2026-12-21", dayOf);
    expect(s.today.calls).toBe(2);
    expect(s.today.unpriced).toBe(1);
    expect(s.month.calls).toBe(3);
    expect(s.month.input).toBe(5010);
    expect(s.month.cost).toBeCloseTo((1000 * 2 + 500 * 10 + 4000 * 2 + 1000 * 10) / 1e6);
    expect(s.features.map((f) => f.label)).toEqual(["Calendar screenshot", "Brain dump", "Meals"]);
    expect(s.days).toHaveLength(14);
    expect(s.days.at(-1)).toEqual({ day: "2026-12-21", cost: expect.closeTo(0.007, 6) });
    expect(s.days[0].day).toBe("2026-12-08");
  });

  it("formats tokens and dollars", () => {
    expect(tokens(980)).toBe("980");
    expect(tokens(34_000)).toBe("34K");
    expect(tokens(1_250)).toBe("1.3K");
    expect(tokens(1_200_000)).toBe("1.2M");
    expect(dollars(0)).toBe("$0");
    expect(dollars(0.004)).toBe("<$0.01");
    expect(dollars(0.4234)).toBe("$0.42");
    expect(dollars(12.4)).toBe("$12");
    expect(featureLabel("work")).toBe("Work");
    expect(featureLabel("new_thing")).toBe("new_thing");
  });
});

describe("limitState", () => {
  it("is null without a limit", () => {
    expect(limitState(5, null)).toBeNull();
    expect(limitState(5, "0")).toBeNull();
  });
  it("says ok, near at 80%, and over at 100%", () => {
    expect(limitState(7.9, 10)?.level).toBe("ok");
    expect(limitState(8, "10.00")).toMatchObject({ level: "near", pct: 80, limit: 10 });
    expect(limitState(10, 10)?.level).toBe("over");
    expect(limitState(12.5, 10)).toMatchObject({ level: "over", pct: 125 });
  });
  it("adds up the estimated cost of rows", () => {
    const r = { model: "claude-sonnet-5-5", input_tokens: 1_000_000, output_tokens: 100_000, cache_read_tokens: 0, cache_write_tokens: 0 };
    expect(totalCost([r, r, { ...r, model: "unknown" }])).toBeCloseTo(6);
  });
});
