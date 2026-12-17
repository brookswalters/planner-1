import { describe, expect, it } from "vitest";
import { quickParse } from "@/lib/quick-parse";
import { isDayDeadline } from "@/lib/due";
import { ctDateOf, ctMinutesOf } from "@/lib/time";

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
      "Meet with Terry",
    ]);
    expect(t.every((x) => x.area === "work" && x.project === "RTC")).toBe(true);
    // the nested two are steps of the meeting; "… after" waits on the step before it
    expect(t[2].parent_ref).toBe(t[1].ref);
    expect(t[3].parent_ref).toBe(t[1].ref);
    expect(t[0].parent_ref).toBeNull();
    expect(t[3]).toMatchObject({ title: "Meet with Terry", after_ref: t[2].ref });
    expect(t[2].after_ref).toBeNull();
    expect(t.every((x) => x.notes === null)).toBe(true);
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

  it("“then …” waits on the line before; the first step of a task waits on the task", () => {
    const t = quickParse("- order parts\n- then install them\n- test it after", today)!;
    expect(t.map((x) => x.title)).toEqual(["Order parts", "Install them", "Test it"]);
    expect(t[1].after_ref).toBe(t[0].ref);
    expect(t[2].after_ref).toBe(t[1].ref);
    const n = quickParse("- launch\n  - then announce", today)!;
    expect(n[1]).toMatchObject({ parent_ref: n[0].ref, after_ref: n[0].ref });
  });

  it("a heading that reads like a task becomes one, with the list as its steps", () => {
    const text =
      "Get Sam another gift for secret santa ($15)\nGet another gift for the gift exchange ($15)\n(Wrap all Christmas gifts Group)\n- Wrap Alex's gifts\n= Nephew and niece's gifts\n- Parents gifts\n- Secret Santa gifts";
    const t = quickParse(text, today)!;
    expect(t.map((x) => x.title)).toEqual([
      "Get Sam another gift for secret santa ($15)",
      "Get another gift for the gift exchange ($15)",
      "Wrap all Christmas gifts",
      "Wrap Alex's gifts",
      "Nephew and niece's gifts",
      "Parents gifts",
      "Secret Santa gifts",
    ]);
    const wrap = t[2];
    expect(t.slice(3).every((x) => x.parent_ref === wrap.ref && x.area === "personal")).toBe(true);
    expect(t[0].parent_ref).toBeNull();
    expect(wrap.parent_ref).toBeNull();
  });

  it("a one-word heading stays a tag; “Gifts:” too", () => {
    expect(quickParse("Gifts:\n- wrap them\n- ship them", today)!.map((x) => [x.title, x.parent_ref])).toEqual([
      ["Wrap them (Gifts)", null],
      ["Ship them (Gifts)", null],
    ]);
  });

  it("an item's own words win, and one odd line doesn't recolor the list", () => {
    const t = quickParse("Errands\n- pay the water bill\n- pick up dry cleaning", today)!;
    expect(t[0].area).toBe("money");
    expect(t[1].area).toBe("personal");
  });
});

describe("quickParse deadlines", () => {
  it("reads a day-only deadline as the end of that day and keeps it on today's list", () => {
    const [t] = quickParse("Wrap gifts by Friday", today)!;
    expect(t).toMatchObject({ title: "Wrap gifts", plan_date: today, start_at: null });
    expect(ctDateOf(t.due_at!)).toBe("2026-12-18");
    expect(isDayDeadline(t.due_at!)).toBe(true);
  });

  it("reads dates, holidays and times", () => {
    const t = quickParse("Send report due 12/24 at 5pm\nOrder cake before Christmas Eve\nBuy tree by tomorrow noon\nFinish deck by Friday at 3\nPay rent by Jan 1st", today)!;
    expect(t.map((x) => x.title)).toEqual(["Send report", "Order cake", "Buy tree", "Finish deck", "Pay rent"]);
    expect([ctDateOf(t[0].due_at!), ctMinutesOf(t[0].due_at!)]).toEqual(["2026-12-24", 17 * 60]);
    expect([ctDateOf(t[1].due_at!), isDayDeadline(t[1].due_at!)]).toEqual(["2026-12-24", true]);
    expect([ctDateOf(t[2].due_at!), ctMinutesOf(t[2].due_at!)]).toEqual(["2026-12-17", 12 * 60]);
    expect([ctDateOf(t[3].due_at!), ctMinutesOf(t[3].due_at!)]).toEqual(["2026-12-18", 15 * 60]);
    expect(ctDateOf(t[4].due_at!)).toBe("2027-01-01");
    expect(t.every((x) => x.plan_date === today && x.start_at === null)).toBe(true);
  });

  it("a past month/day means next year, and ordinary words are left alone", () => {
    expect(ctDateOf(quickParse("Book flight by 12/1", today)![0].due_at!)).toBe("2027-12-01");
    expect(quickParse("Clean before guests arrive", today)![0]).toMatchObject({ title: "Clean before guests arrive", due_at: null });
  });

  it("still plans a day and sets a deadline in one line", () => {
    const [t] = quickParse("Draft speech Monday by Thursday", today)!;
    expect(t).toMatchObject({ title: "Draft speech", plan_date: "2026-12-21" });
    expect(ctDateOf(t.due_at!)).toBe("2026-12-17");
  });

  it("a deadline after a group heading goes on the task, not in its title", () => {
    const t = quickParse("(Wrap all zz gifts Group) by Dec 23\n- Wrap partner gifts\n- Parents gifts", today)!;
    expect(t.map((x) => x.title)).toEqual(["Wrap all zz gifts", "Wrap partner gifts", "Parents gifts"]);
    expect(ctDateOf(t[0].due_at!)).toBe("2026-12-23");
    expect(t.slice(1).every((x) => x.parent_ref === t[0].ref && x.due_at === null)).toBe(true);
  });
});
