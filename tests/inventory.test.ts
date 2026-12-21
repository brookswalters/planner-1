import { describe, expect, it } from "vitest";
import { byRoom, inventoryCsv, lineValue, parseValue, roomChoices, totals, type HomeItem } from "@/lib/inventory";

const it0 = (o: Partial<HomeItem>): HomeItem => ({ id: Math.random().toString(), name: "Thing", room: "Office", category: "other", value: null, quantity: 1, bought_on: null, brand: null, serial: null, notes: null, photo_path: null, document_id: null, ...o });

describe("home inventory", () => {
  it("values a line by quantity", () => {
    expect(lineValue({ value: 25, quantity: 4 })).toBe(100);
    expect(lineValue({ value: null, quantity: 3 })).toBe(0);
  });
  it("groups by room, biggest room and item first", () => {
    const g = byRoom([it0({ name: "Lamp", room: "Office", value: 50 }), it0({ name: "TV", room: "Living room", value: 900 }), it0({ name: "Desk", room: "Office", value: 300 }), it0({ name: "Rug", room: " ", value: 10 })]);
    expect(g.map((x) => x.room)).toEqual(["Living room", "Office", "Other"]);
    expect(g[1].items.map((i) => i.name)).toEqual(["Desk", "Lamp"]);
    expect(g[1].total).toBe(350);
  });
  it("counts what's missing", () => {
    const t = totals([it0({ value: 1200, category: "electronics", quantity: 2 }), it0({ value: 100, category: "electronics", serial: "X1", photo_path: "p" }), it0({ category: "jewelry" })]);
    expect(t).toEqual({ count: 4, value: 2500, noValue: 1, noPhoto: 2, noSerial: 1 });
  });
  it("offers used rooms then the starter list, no repeats", () => {
    const r = roomChoices([{ room: "Den" }, { room: "office" }]);
    expect(r.slice(0, 2)).toEqual(["Den", "office"]);
    expect(r.filter((x) => x.toLowerCase() === "office")).toHaveLength(1);
  });
  it("makes a safe CSV", () => {
    const csv = inventoryCsv([it0({ name: "=HYPERLINK(1)", value: 10, quantity: 2, notes: 'Has "quotes", commas' })]);
    const [head, row] = csv.trim().split("\n");
    expect(head.startsWith("Room,Item,Category")).toBe(true);
    expect(row).toContain("'=HYPERLINK(1)");
    expect(row).toContain("10.00,20.00");
    expect(row).toContain('"Has ""quotes"", commas"');
  });
  it("parses values", () => {
    expect(parseValue("$1,245.50")).toBe(1245.5);
    expect(parseValue("")).toBeNull();
    expect(parseValue("abc")).toBeUndefined();
    expect(parseValue("-5")).toBeUndefined();
  });
});
