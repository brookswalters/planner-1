import { describe, expect, it } from "vitest";
import { STARTER_ITEMS } from "@/lib/car";
import { matchItem, receiptNote, sumLines, validateReceipt } from "@/lib/car-receipt";

const items = STARTER_ITEMS.map((s, i) => ({ id: `i${i}`, name: s.name }));
const id = (name: string) => items.find((i) => i.name === name)!.id;

describe("car receipts", () => {
  it("matches generic jobs to your own items", () => {
    expect(matchItem("oil_change", items)).toBe(id("Oil change"));
    expect(matchItem("tire_rotation", items)).toBe(id("Tire rotation"));
    expect(matchItem("engine_air_filter", items)).toBe(id("Engine air filter"));
    expect(matchItem("cabin_air_filter", items)).toBe(id("Cabin air filter"));
    expect(matchItem("wipers", items)).toBe(id("Wiper blades"));
    expect(matchItem("brakes", items)).toBe(id("Brake check"));
    expect(matchItem("battery", items)).toBeNull();
    expect(matchItem("tires", [{ id: "x", name: "Tire rotation" }])).toBeNull();
    expect(matchItem("tires", [{ id: "x", name: "New tires" }])).toBe("x");
    expect(matchItem("engine_air_filter", [{ id: "a", name: "Air filter" }])).toBe("a");
    expect(matchItem("inspection", items)).toBeNull();
  });

  it("cleans up what Claude read", () => {
    const r = validateReceipt(
      {
        date: "2026-12-12",
        shop: "  Quick Lube ",
        miles: 48211.4,
        total: 112.456,
        lines: [
          { description: " Full  synthetic oil change ", cost: 79.99, job: "oil_change", kind: "fee" },
          { description: "Tax & fees", cost: 8.1, job: "none", kind: "fee" },
          { description: "Mystery", cost: -5, job: "teleport", kind: "magic" },
          { description: "", cost: 3, job: "none", kind: "fee" },
          "junk",
        ],
      },
      "2026-12-16",
    );
    expect(r).toEqual({
      date: "2026-12-12",
      shop: "Quick Lube",
      miles: 48211,
      total: 112.46,
      lines: [
        { description: "Full synthetic oil change", cost: 79.99, job: "oil_change", kind: "service" },
        { description: "Tax & fees", cost: 8.1, job: "none", kind: "fee" },
        { description: "Mystery", cost: null, job: "none", kind: "other" },
      ],
    });
  });

  it("a missing or future date becomes today", () => {
    expect(validateReceipt({ date: null, lines: [] }, "2026-12-16").date).toBe("2026-12-16");
    expect(validateReceipt({ date: "2027-01-02", lines: [] }, "2026-12-16").date).toBe("2026-12-16");
    expect(validateReceipt(null, "2026-12-16")).toEqual({ date: "2026-12-16", shop: null, miles: null, total: null, lines: [] });
  });

  it("adds up and marks", () => {
    expect(sumLines([{ cost: 0.1 }, { cost: 0.2 }, { cost: null }])).toBe(0.3);
    expect(receiptNote(null)).toBe("🧾 Shop receipt");
  });
});
