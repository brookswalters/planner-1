import { describe, expect, it } from "vitest";
import { quickParse } from "@/lib/quick-parse";
import { ctMinutesOf } from "@/lib/time";

const today = "2026-12-16"; // a Wednesday

describe("quickParse", () => {
  it("splits a comma list and reads days, times and lengths", () => {
    const t = quickParse("dentist call tomorrow at 3, groceries, finish report by 5pm (45m)", today)!;
    expect(t.map((x) => x.title)).toEqual(["Dentist call", "Groceries", "Finish report"]);
    expect(t[0]).toMatchObject({ area: "health", plan_date: "2026-12-17", duration_min: null });
    expect(ctMinutesOf(t[0].start_at!)).toBe(15 * 60);
    expect(t[1]).toMatchObject({ area: "meals", plan_date: today, start_at: null });
    expect(t[2]).toMatchObject({ area: "work", duration_min: 45, start_at: null });
    expect(ctMinutesOf(t[2].due_at!)).toBe(17 * 60);
  });

  it("keeps the heading a nested list sits under", () => {
    const t = quickParse("FG Tablets\n  - Document and close defects\n  - Confirm IRW tags with Allen\n  - Conduct UAT", today)!;
    expect(t.map((x) => x.title)).toEqual(["Document and close defects", "Confirm IRW tags with Allen", "Conduct UAT"]);
    expect(t.every((x) => x.area === "work" && x.duration_min === null && x.project === "FG Tablets")).toBe(true);
  });

  it("handles 'Heading:' with bullets under it and a weekday", () => {
    const t = quickParse("Hank:\n- vet friday\n- buy kibble!\nPay rent", today)!;
    expect(t[0]).toMatchObject({ title: "Vet (Hank)", area: "dog_care", plan_date: "2026-12-18" });
    expect(t[1]).toMatchObject({ title: "Buy kibble (Hank)", priority: 1 });
    expect(t[2]).toMatchObject({ title: "Pay rent", area: "money" });
  });

  it("leaves stories, memories and long sentences to Claude", () => {
    expect(quickParse("went to the brewers game with my friends last night, they won", today)).toBeNull();
    expect(quickParse("I need to figure out the whole plan for the offsite and who is coming and what we will do there", today)).toBeNull();
    expect(quickParse("Call mom. Then think about what to get her for the holidays this year.", today)).toBeNull();
    expect(quickParse("   ", today)).toBeNull();
  });

  it("a single short line is one task", () => {
    expect(quickParse("call the plumber", today)).toEqual([expect.objectContaining({ title: "Call the plumber", area: "home" })]);
  });
});

describe("areaLearner", () => {
  it("puts a project name where you usually file it", async () => {
    const { areaLearner } = await import("@/lib/quick-parse");
    const learn = areaLearner([
      { title: "FG Tablets sign-off", area: "work" },
      { title: "Prep FG Tablets demo", area: "work" },
      { title: "Buy gift for mom", area: "personal" },
    ]);
    expect(learn("Label boxes (FG Tablets)")).toBe("work");
    expect(learn("Something new")).toBeNull();
    expect(quickParse("FG Tablets\n  - label boxes", today, learn)![0].area).toBe("work");
  });
});

describe("quickParse outlines", () => {
  it("a project line over bullets is a heading; steps under a task keep its area", () => {
    const text =
      "RTC Project\n- Confrm requirements with Amanda\n- Meet w/ Trey to confirm CBC ITEMS screens\n   - discuss solutions possible for what we learned\n   - meet with Terry after";
    const t = quickParse(text, today)!;
    expect(t.map((x) => x.title)).toEqual([
      "Confrm requirements with Amanda",
      "Meet w/ Trey to confirm CBC ITEMS screens",
      "Discuss solutions possible for what we learned",
      "Meet with Terry after",
    ]);
    expect(t.every((x) => x.area === "work" && x.project === "RTC")).toBe(true);
    expect(t[2].notes).toBe("Part of: Meet w/ Trey to confirm CBC ITEMS screens");
    expect(t[0].notes).toBeNull();
  });

  it("a plain list under a plain heading takes the heading's area", () => {
    const t = quickParse("Hank\n- buy treats\n- nail trim", today)!;
    expect(t.map((x) => [x.title, x.area])).toEqual([
      ["Buy treats (Hank)", "dog_care"],
      ["Nail trim (Hank)", "dog_care"],
    ]);
  });

  it("a heading that names one of your projects is that project, spelled your way", () => {
    const t = quickParse("rtc project\n- call vendor\n- update timeline", today, undefined, ["RTC", "FG Tablets"])!;
    expect(t.map((x) => [x.title, x.area, x.project])).toEqual([
      ["Call vendor", "work", "RTC"],
      ["Update timeline", "work", "RTC"],
    ]);
    expect(quickParse("Hank\n- buy treats", today, undefined, ["RTC"])![0].project).toBeNull();
  });

  it("an item's own words win, and one odd line doesn't recolor the list", () => {
    const t = quickParse("Errands\n- pay the water bill\n- pick up dry cleaning", today)!;
    expect(t[0].area).toBe("money");
    expect(t[1].area).toBe("personal");
  });
});
