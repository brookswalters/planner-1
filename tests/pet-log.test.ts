import { describe, expect, it } from "vitest";
import { barkPatterns, buyAgainDue, ctParts, partOf, patternLine, petSpending, planEffect, stuffSpent, toyLongevity, triggerChoices, type Bark, type Stuff } from "@/lib/pet-log";

const today = "2026-12-21";
let n = 0;
// Chicago is UTC-6 in December: 18:00 CT = 00:00Z the next day
const bark = (day: string, hourCT: number, trigger: string, extra: Partial<Bark> = {}): Bark => ({
  id: `b${++n}`,
  pet_id: "p",
  at: new Date(Date.parse(`${day}T00:00:00Z`) + (hourCT + 6) * 36e5).toISOString(),
  trigger,
  level: 2,
  calm: false,
  note: null,
  ...extra,
});
const stuff = (name: string, got_on: string, extra: Partial<Stuff> = {}): Stuff => ({
  id: `s${++n}`,
  pet_id: "p",
  name,
  kind: "toy",
  got_on,
  cost: 10,
  store: null,
  verdict: null,
  gone_on: null,
  buy_again: false,
  note: null,
  ...extra,
});

describe("barking", () => {
  it("reads Chicago day and hour, and parts of the day", () => {
    expect(ctParts(bark("2026-12-20", 18, "x").at)).toEqual({ day: "2026-12-20", hour: 18 });
    expect([partOf(6), partOf(12), partOf(17), partOf(20), partOf(2)]).toEqual(["morning", "midday", "afternoon", "evening", "night"]);
  });
  it("finds the pattern and keeps calm wins apart", () => {
    const b = [
      bark("2026-12-20", 18, "People walking by"),
      bark("2026-12-19", 17, "People walking by"),
      bark("2026-12-18", 16, "People walking by", { level: 3 }),
      bark("2026-12-17", 9, "Doorbell / knock"),
      bark("2026-12-16", 18, "People walking by", { calm: true }),
      bark("2026-10-01", 18, "Old"),
    ];
    const p = barkPatterns(b, today);
    expect(p.total).toBe(4);
    expect(p.wins).toBe(1);
    expect(p.bad).toBe(1);
    expect(p.byTrigger[0]).toEqual(["People walking by", 3]);
    expect(p.byPart[0]).toEqual(["afternoon", 3]);
    expect(patternLine(p)).toBe("Mostly people walking by (75%), in the afternoon");
    expect(p.weeks).toHaveLength(8);
    expect(p.weeks.at(-1)).toMatchObject({ episodes: 4, wins: 1 });
    expect(triggerChoices(b).slice(-1)).toEqual(["Old"]);
  });
  it("compares a plan's weeks with the 3 weeks before", () => {
    const before = Array.from({ length: 21 }, (_, i) => bark(new Date(Date.parse("2026-11-11") + i * 864e5).toISOString().slice(0, 10), 18, "Doorbell / knock"));
    const after = [bark("2026-12-05", 18, "Doorbell / knock"), bark("2026-12-12", 18, "Doorbell / knock", { calm: true })];
    const e = planEffect({ id: "x", pet_id: "p", name: "Place on doorbell", started_on: "2026-12-02", ended_on: null, note: null }, [...before, ...after], today);
    expect(e.ranDays).toBe(20);
    expect(e.beforeWk).toBe(7);
    expect(e.sinceWk).toBe(0.4);
    expect(e.wins).toBe(1);
    expect(e.change).toBe(-94);
    expect(planEffect({ id: "y", pet_id: "p", name: "New", started_on: "2026-12-18", ended_on: null, note: null }, before, today).change).toBeNull();
  });
});

describe("stuff", () => {
  it("adds up the month, counting toys/treats/chews for the budget", () => {
    const s = [stuff("Rope", "2026-12-02", { cost: 12 }), stuff("Bully sticks", "2026-12-05", { kind: "chew", cost: 20 }), stuff("Harness", "2026-12-07", { kind: "gear", cost: 40 }), stuff("Ball", "2026-11-30", { cost: 5 })];
    expect(stuffSpent(s, "2026-12")).toEqual({ budgeted: 32, all: 72 });
  });
  it("flags buy-again items that ran out or are about due", () => {
    const s = [
      stuff("Bully sticks", "2026-10-01", { kind: "chew", gone_on: "2026-10-21" }),
      stuff("Bully sticks", "2026-12-02", { kind: "chew", buy_again: true }),
      stuff("Salmon bites", "2026-12-10", { kind: "treat", buy_again: true, gone_on: "2026-12-20" }),
      stuff("Liver treats", "2026-12-15", { kind: "treat", buy_again: true }),
    ];
    const due = buyAgainDue(s, today);
    expect(due.map((d) => [d.latest.name, d.why])).toEqual([
      ["Bully sticks", "Usually lasts about 20 days"],
      ["Salmon bites", "Ran out"],
    ]);
  });
  it("ranks toys by how long they last", () => {
    const s = [stuff("Rope", "2026-11-01", { gone_on: "2026-11-21" }), stuff("Squeaky duck", "2026-11-01", { gone_on: "2026-11-03", verdict: "destroyed" }), stuff("Ball", "2026-12-01")];
    expect(toyLongevity(s).map((h) => [h.latest.name, h.avgDays])).toEqual([
      ["Rope", 20],
      ["Squeaky duck", 2],
    ]);
  });
});

describe("spending from Money", () => {
  it("counts the pet category and pet stores", () => {
    const t = (posted_on: string, description: string, amount: number, category = "Shopping") => ({ posted_on, description, amount, category, account: null });
    const s = petSpending(
      [t("2026-12-03", "CHEWY.COM", -45.5), t("2026-12-09", "Animal Hospital", -120, "Pets"), t("2026-11-20", "PETSMART #123", -30), t("2026-12-04", "GROCER", -60), t("2026-12-05", "CHEWY.COM", 10)],
      "Pets",
      today,
    );
    expect(s.month).toBe(165.5);
    expect(s.year).toBe(195.5);
    expect(s.months.at(-2)).toEqual({ month: "2026-11", spent: 30 });
  });
});
