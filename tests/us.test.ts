import { describe, expect, it } from "vitest";
import { countdown, countdowns, makeCode, nextOccurrence, surprise, upcomingPlans, type UsItem } from "@/lib/us";

const item = (p: Partial<UsItem>): UsItem => ({ id: "x", kind: "plan", title: "t", notes: null, day: null, start_time: null, end_time: null, who: null, done: false, created_by: "u", created_at: "", ...p });

describe("Us", () => {
  it("counts down to yearly and one-time dates", () => {
    expect(countdown({ on_date: "2024-02-10", yearly: true }, "2026-12-16")).toEqual({ next: "2027-02-10", days: 56, label: "In 56 days · 3 years" });
    expect(countdown({ on_date: "2025-12-16", yearly: true }, "2026-12-16")?.label).toBe("Today! · 1 year");
    expect(countdown({ on_date: "2026-12-17", yearly: false }, "2026-12-16")?.label).toBe("Tomorrow");
    expect(countdown({ on_date: "2026-12-01", yearly: false }, "2026-12-16")).toBeNull();
    expect(nextOccurrence({ on_date: "2024-02-29", yearly: true }, "2026-12-16")).toBe("2027-02-28");
    expect(nextOccurrence({ on_date: "2024-02-29", yearly: true }, "2027-12-16")).toBe("2028-02-29");
  });
  it("sorts countdowns and plans", () => {
    const ds = countdowns(
      [
        { id: "a", title: "A", on_date: "2020-03-01", yearly: true },
        { id: "b", title: "B", on_date: "2026-12-20", yearly: false },
        { id: "c", title: "C", on_date: "2026-01-01", yearly: false },
      ],
      "2026-12-16",
    );
    expect(ds.map((x) => x.d.id)).toEqual(["b", "a"]);
    const ps = upcomingPlans(
      [item({ id: "1", day: "2026-12-20", start_time: "19:00" }), item({ id: "2", day: "2026-12-20", start_time: "12:00" }), item({ id: "3" }), item({ id: "4", day: "2026-12-01" }), item({ id: "5", kind: "idea" }), item({ id: "6", day: "2026-12-18", done: true })],
      "2026-12-16",
    );
    expect(ps.map((p) => p.id)).toEqual(["2", "1", "3"]);
  });
  it("surprises with a different idea, and makes readable codes", () => {
    const ideas = [item({ id: "a", kind: "idea" }), item({ id: "b", kind: "idea" })];
    expect(surprise(ideas, "a", () => 0)?.id).toBe("b");
    expect(surprise([ideas[0]], "a")?.id).toBe("a");
    expect(surprise([], null)).toBeNull();
    const code = makeCode();
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
  });
});
