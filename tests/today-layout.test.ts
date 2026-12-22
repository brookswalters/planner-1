import { describe, expect, it } from "vitest";
import { DEFAULT_LAYOUT, TILES, isDefault, move, normalize, placed, toggle } from "@/lib/today-layout";

describe("today layout", () => {
  it("defaults to the original order, all shown", () => {
    expect(normalize(null)).toEqual(DEFAULT_LAYOUT);
    expect(DEFAULT_LAYOUT.order[0]).toBe("due");
    expect(isDefault(DEFAULT_LAYOUT)).toBe(true);
  });
  it("drops junk and repeats, keeps hidden", () => {
    const l = normalize({ order: ["weather", "nope", "weather", 5, "due"], hidden: ["cards", "zzz", "cards"] });
    expect(l.order.slice(0, 1)).toEqual(["weather"]);
    expect(l.order.filter((x) => x === "weather")).toHaveLength(1);
    expect(l.order).toHaveLength(TILES.length);
    expect(l.hidden).toEqual(["cards"]);
  });
  it("puts a tile the saved layout doesn't know right after the one it follows by default", () => {
    const saved = DEFAULT_LAYOUT.order.filter((x) => x !== "pet-shots").reverse();
    const l = normalize({ order: saved, hidden: [] });
    expect(l.order.indexOf("pet-shots")).toBe(l.order.indexOf("checkups") + 1);
  });
  it("moves and toggles", () => {
    let l = move(DEFAULT_LAYOUT, "habits", -1);
    expect(l.order.slice(0, 2)).toEqual(["habits", "due"]);
    expect(move(l, "habits", -1)).toBe(l);
    l = toggle(l, "weather");
    expect(l.hidden).toEqual(["weather"]);
    expect(toggle(l, "weather").hidden).toEqual([]);
    expect(isDefault(l)).toBe(false);
  });
  it("splits shown tiles between the columns", () => {
    const p = placed(toggle(move(DEFAULT_LAYOUT, "goals", -1), "weather"));
    expect(p.all).not.toContain("weather");
    expect(p.reflect).toEqual(["goals", "on-this-day", "week", "slipping"]);
    expect(p.main).not.toContain("goals");
  });
});
