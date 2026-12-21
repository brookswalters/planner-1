import { describe, expect, it } from "vitest";
import { shotDue, shotIdeas, shotItems, shotLine, type PetShot } from "@/lib/pet-shots";
import { radarItems } from "@/lib/radar";

const today = "2027-01-10";
const shot = (o: Partial<PetShot>): PetShot => ({ id: "s", pet_id: "dog", name: "Rabies", every_months: 12, last_on: null, due_on: null, notes: null, ...o });
const pets = [{ id: "dog", name: "Pup" }];

describe("shotDue", () => {
  it("uses the certificate date over the interval", () => {
    expect(shotDue(shot({ last_on: "2026-03-01" }))).toBe("2027-03-01");
    expect(shotDue(shot({ last_on: "2026-03-01", every_months: 36 }))).toBe("2029-03-01");
    expect(shotDue(shot({ last_on: "2026-03-01", due_on: "2028-02-15" }))).toBe("2028-02-15");
    expect(shotDue(shot({}))).toBeNull();
  });
});

describe("shotItems", () => {
  const items = shotItems(
    [
      shot({ id: "a", name: "Yearly exam", last_on: "2026-04-01" }),
      shot({ id: "b", name: "Bordetella", last_on: "2026-01-20" }),
      shot({ id: "c", name: "Rabies", last_on: "2025-12-01" }),
      shot({ id: "d", name: "Pet license" }),
    ],
    pets,
    today,
  );
  it("orders due, soon, never, later", () => {
    expect(items.map((i) => `${i.shot.id}:${i.state}`)).toEqual(["c:due", "b:soon", "d:never", "a:ok"]);
    expect(items[0].pet?.name).toBe("Pup");
  });
  it("words each state", () => {
    expect(items.map((i) => shotLine(i, (d) => d))).toEqual(["Due since 2026-12-01", "Due in 10 days", "When was it last done?", "Next due 2027-04-01"]);
  });
});

describe("shotIdeas", () => {
  it("offers what's not added, by species", () => {
    expect(shotIdeas("cat", [{ name: "rabies" }])).toEqual(["FVRCP", "FeLV", "Yearly exam"]);
    expect(shotIdeas(undefined, [])).toContain("Bordetella");
  });
});

describe("radar", () => {
  const src = { recurring: [], cars: [], carItems: [], meds: [], petMeds: [], pets, petShots: [shot({ id: "x", last_on: "2026-02-01" }), shot({ id: "y", name: "Exam", last_on: "2026-12-01" }), shot({ id: "z", name: "Old", last_on: "2025-06-01" })] };
  it("lists shots due in the window, overdue ones today", () => {
    const r = radarItems(src, today).filter((x) => x.key.startsWith("ps:"));
    expect(r.map((x) => `${x.key}|${x.day}|${x.title}|${x.note}`)).toEqual(["ps:z|2027-01-10|Pup: Old|Overdue", "ps:x|2027-02-01|Pup: Rabies|Due"]);
  });
});

describe("prettyDateYear", () => {
  it("names the year only when it isn't this year", async () => {
    const { prettyDateYear } = await import("@/lib/time");
    expect(prettyDateYear("2027-12-21", "2026-12-21")).toBe("Dec 21, 2027");
    expect(prettyDateYear("2026-11-21", "2026-12-21")).toBe("Sat, Nov 21");
    expect(prettyDateYear("2027-01-01", "2026-12-31")).toBe("Tomorrow");
  });
});
