import { describe, expect, it } from "vitest";
import { giftSummary, memoriesWith, nextGiftStage, nextOccurrence, upcomingDates, type PersonNote } from "@/lib/people";

const note = (p: Partial<PersonNote>): PersonNote => ({ id: Math.random().toString(), person_id: "p", kind: "important_date", category: null, title: "x", details: null, link: null, price: null, status: null, occasion: null, happens_on: null, created_at: "", ...p });

describe("nextOccurrence", () => {
  it("finds this year's or next year's date", () => {
    expect(nextOccurrence("1998-12-28", "2026-12-14")).toBe("2026-12-28");
    expect(nextOccurrence("1998-03-02", "2026-12-14")).toBe("2027-03-02");
    expect(nextOccurrence("2020-12-14", "2026-12-14")).toBe("2026-12-14");
    expect(nextOccurrence("2030-05-01", "2026-12-14")).toBe("2030-05-01");
  });
  it("handles Feb 29 like the database", () => {
    expect(nextOccurrence("2000-02-29", "2027-01-10")).toBe("2027-02-28");
    expect(nextOccurrence("2000-02-29", "2027-03-01")).toBe("2028-02-29");
  });
});

describe("upcomingDates", () => {
  it("sorts by days away and works out the age", () => {
    const list = upcomingDates(
      [
        note({ title: "Anniversary", happens_on: "2024-03-02", occasion: "anniversary" }),
        note({ title: "Sam's birthday", happens_on: "1999-12-28", occasion: "birthday" }),
        note({ kind: "gift_idea", title: "Candle" }),
      ],
      "2026-12-14",
    );
    expect(list.map((d) => [d.note.title, d.days, d.turning])).toEqual([
      ["Sam's birthday", 14, 27],
      ["Anniversary", 78, null],
    ]);
  });
});

describe("gifts and memories", () => {
  it("moves gifts along and sums what's been given", () => {
    expect([nextGiftStage("idea"), nextGiftStage("bought"), nextGiftStage("given")]).toEqual(["bought", "given", null]);
    const s = giftSummary([
      note({ kind: "gift_idea", status: "idea" }),
      note({ kind: "gift_idea", status: "given", price: 40 }),
      note({ kind: "gift_idea", status: "given", price: 25.5 }),
      note({ kind: "gift_idea", status: "bought" }),
    ]);
    expect(s).toEqual({ ideas: 1, bought: 1, given: 2, spent: 65.5 });
  });
  it("matches memories by name or nickname", () => {
    const ms = [{ people: ["Samantha"] }, { people: ["sam "] }, { people: ["Alex"] }];
    expect(memoriesWith({ name: "Samantha Smith", nickname: "Sam" }, ms)).toHaveLength(2);
  });
});
