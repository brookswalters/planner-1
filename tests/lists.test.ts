import { describe, expect, it } from "vitest";
import { guessColor, parseNote } from "@/lib/lists";

// A real weekly note, as pasted from Apple Notes.
const WEEKLY_NOTE = `To do this week

* Withdraw $150 ( 100 for mom/dad, 50 for Kim?
* Pick up poppy med
* Whip cream

To do Soon

* List Puzzle board (41.25 x 29.5 x 1.75)
* Introduce Hank next step

To buy:

* Ribbon?
* Faucet ring
* Screw for cot

Food to use this week

* beef broth
* Muffins?


Food ideas coming up

* Salmon
*

Groceries

* Mushrooms
* Blueberries
* Onions
* Green beans
* Bell pepper
* Garlic
* Cream of mushroom soup
* Egg noodles
* 6 oz cream cheese
* Whip cream
* Q tips`;

describe("parseNote", () => {
  it("splits the weekly note into its six sections", () => {
    const s = parseNote(WEEKLY_NOTE);
    expect(s.map((x) => x.title)).toEqual([
      "To do this week",
      "To do Soon",
      "To buy",
      "Food to use this week",
      "Food ideas coming up",
      "Groceries",
    ]);
    expect(s[0].items).toEqual(["Withdraw $150 ( 100 for mom/dad, 50 for Kim?", "Pick up poppy med", "Whip cream"]);
    expect(s[1].items[0]).toBe("List Puzzle board (41.25 x 29.5 x 1.75)");
    expect(s[4].items).toEqual(["Salmon"]); // the empty bullet is skipped
    expect(s[5].items).toHaveLength(11);
  });

  it("handles plain-line checklists (no bullets) by blocks", () => {
    const s = parseNote("Groceries\nMilk\nEggs\n\nTo do\nCall mom");
    expect(s).toEqual([
      { title: "Groceries", items: ["Milk", "Eggs"] },
      { title: "To do", items: ["Call mom"] },
    ]);
  });

  it("handles other bullet styles and dedupes", () => {
    const s = parseNote("Errands\n- [ ] bank\n• bank\n☐ post office\n1. pharmacy");
    expect(s[0].items).toEqual(["bank", "post office", "pharmacy"]);
  });

  it("picks colors that match the section", () => {
    expect(guessColor("Groceries")).toBe("green");
    expect(guessColor("Food ideas coming up")).toBe("orange");
    expect(guessColor("To do Soon")).toBe("purple");
    expect(guessColor("Groceries", ["green"])).not.toBe("green");
  });
});

describe("exportNote", () => {
  it("round-trips through parseNote", async () => {
    const { exportNote } = await import("@/lib/lists");
    const parsed = parseNote(WEEKLY_NOTE);
    const sections = parsed.map((p, i) => ({ id: String(i), title: p.title }));
    const items = parsed.flatMap((p, i) => p.items.map((text) => ({ section_id: String(i), text })));
    const text = exportNote(sections, items);
    expect(text.startsWith("To do this week\n• Withdraw $150")).toBe(true);
    expect(parseNote(text)).toEqual(parsed);
  });
  it("template has empty bullets", async () => {
    const { exportNote, STARTER_SECTIONS } = await import("@/lib/lists");
    const t = exportNote(STARTER_SECTIONS.map((s, i) => ({ id: String(i), title: s.title })), []);
    expect(t.split("\n\n")).toHaveLength(STARTER_SECTIONS.length);
    expect(t).toContain("Groceries\n• ");
  });
});
