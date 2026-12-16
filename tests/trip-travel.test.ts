import { describe, expect, it } from "vitest";
import { packFrom, tripForToday } from "@/lib/trips";

const T = (id: string, start_on: string | null, end_on: string | null) => ({ id, start_on, end_on });

describe("trip countdown and packing reuse", () => {
  it("shows the trip going on now, else the next within 30 days", () => {
    const today = "2026-12-16";
    expect(tripForToday([T("a", "2027-01-20", "2027-01-22"), T("b", "2026-12-30", "2027-01-02")], today)?.id).toBe("b");
    expect(tripForToday([T("b", "2026-12-30", null), T("c", "2026-12-14", "2026-12-18")], today)?.id).toBe("c");
    expect(tripForToday([T("a", "2027-01-20", null), T("p", "2026-12-01", "2026-12-03"), T("x", null, null)], today)).toBeNull();
  });
  it("copies only what isn't packed yet", () => {
    const src = [
      { kind: "pack", title: "Charger", category: "Tech" },
      { kind: "pack", title: "charger ", category: "Tech" },
      { kind: "todo", title: "Book hotel", category: null },
      { kind: "pack", title: "Sunscreen", category: "Toiletries" },
    ] as const;
    expect(packFrom([...src], [{ title: "Sunscreen" }]).map((i) => i.title)).toEqual(["Charger"]);
  });
});
