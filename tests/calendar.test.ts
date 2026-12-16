import { describe, expect, it } from "vitest";
import { addMonthsYM, buildDays, dayLoad, loadLevel, monthGrid, moveTask, yearlyOn, KINDS, type CalKind, type Sources } from "@/lib/calendar";
import { ctToISO } from "@/lib/time";

const all = new Set<CalKind>(KINDS.map((k) => k.id));
const empty: Sources = { tasks: [], events: [], trips: [], dates: [], money: [] };

describe("calendar", () => {
  it("builds Monday-first month grids", () => {
    const dec = monthGrid("2026-12");
    expect(dec[0]).toBe("2026-11-30"); // Dec 1 2026 is a Tuesday
    expect(dec.at(-1)).toBe("2027-01-03");
    expect(dec.length % 7).toBe(0);
    expect(monthGrid("2027-02").length).toBe(28); // Feb 2027 starts on a Monday
    expect(addMonthsYM("2026-12", 1)).toBe("2027-01");
    expect(addMonthsYM("2026-01", -1)).toBe("2025-12");
  });

  it("puts yearly dates in the year shown", () => {
    expect(yearlyOn("1994-12-20", 2026)).toBe("2026-12-20");
    expect(yearlyOn("2000-02-29", 2027)).toBe("2027-02-28");
    expect(yearlyOn("2000-02-29", 2028)).toBe("2028-02-29");
  });

  it("collects everything by day, all-day first then by time", () => {
    const days = buildDays(
      {
        tasks: [
          {
            id: "a",
            title: "Write BRD",
            area: "work",
            status: "todo",
            plan_date: "2026-12-16",
            start_at: "2026-12-16T15:00:00.000Z",
            due_at: "2026-12-18T23:00:00.000Z",
          },
          { id: "b", title: "Groceries", area: "personal", status: "done", plan_date: "2026-12-16", start_at: null, due_at: null },
          { id: "c", title: "Gone", area: "personal", status: "dropped", plan_date: "2026-12-16", start_at: null, due_at: null },
        ],
        events: [
          {
            id: "e1",
            title: "Standup",
            start_at: "2026-12-16T14:30:00.000Z",
            end_at: "2026-12-16T14:45:00.000Z",
            all_day: false,
            calendar: "work",
          },
          {
            id: "e2",
            title: "Holiday",
            start_at: "2026-12-24T00:00:00.000Z",
            end_at: "2026-12-26T00:00:00.000Z",
            all_day: true,
            calendar: "personal",
          },
        ],
        trips: [{ id: "t1", destination: "Denver", start_on: "2026-12-30", end_on: "2027-01-02" }],
        dates: [{ id: "p1", title: "Birthday", occasion: "birthday", happens_on: "1995-12-16", person: "Ken" }],
        money: [{ id: "m1", name: "Rent", on_date: "2026-12-16", amount: -1200, kind: "bill", done: false }],
      },
      "2026-11-30",
      "2027-01-03",
      all,
    );
    expect(days.get("2026-12-16")!.map((i) => i.title)).toEqual(["🎂 Ken: Birthday", "$1,200 Rent", "Groceries", "Standup", "Write BRD"]);
    expect(days.get("2026-12-18")![0]).toMatchObject({ kind: "due", title: "Due: Write BRD" });
    expect(days.get("2026-12-24")?.[0].title).toBe("Holiday");
    expect(days.get("2026-12-25")?.[0].title).toBe("Holiday");
    expect(days.get("2026-12-26")).toBeUndefined();
    expect([...days.keys()].filter((d) => days.get(d)!.some((i) => i.kind === "trip"))).toEqual([
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
    ]);
  });

  it("filters by kind and range", () => {
    const src: Sources = { ...empty, money: [{ id: "m", name: "Pay", on_date: "2026-12-19", amount: 2000, kind: "income", done: false }] };
    expect(buildDays(src, "2026-12-01", "2026-12-31", all).get("2026-12-19")![0].title).toBe("+$2,000 Pay");
    expect(buildDays(src, "2026-12-01", "2026-12-31", new Set<CalKind>(["task"])).size).toBe(0);
    expect(buildDays(src, "2026-12-20", "2026-12-31", all).size).toBe(0);
  });

  it("moving a timed task keeps its time", () => {
    const moved = moveTask({ plan_date: "2026-12-16", start_at: "2026-12-16T15:00:00.000Z" }, "2026-12-18", ctToISO);
    expect(moved).toEqual({ plan_date: "2026-12-18", start_at: "2026-12-18T15:00:00.000Z" });
    expect(moveTask({ plan_date: null, start_at: null }, "2026-12-18", ctToISO)).toEqual({ plan_date: "2026-12-18", start_at: null });
  });

  it("adds up a day's load: timed meetings plus tasks still to do", () => {
    const src: Sources = {
      tasks: [
        { id: "a", title: "Deck", area: "work", status: "todo", plan_date: "2026-12-16", start_at: null, due_at: null, duration_min: 120 },
        { id: "b", title: "Call", area: "personal", status: "todo", plan_date: "2026-12-16", start_at: null, due_at: null, duration_min: null },
        { id: "c", title: "Done", area: "personal", status: "done", plan_date: "2026-12-16", start_at: null, due_at: null, duration_min: 60 },
      ],
      events: [
        { id: "e1", title: "Offsite", start_at: "2026-12-16T15:00:00.000Z", end_at: "2026-12-16T20:00:00.000Z", all_day: false, calendar: "work" },
        { id: "e2", title: "Holiday", start_at: "2026-12-16T00:00:00.000Z", end_at: "2026-12-17T00:00:00.000Z", all_day: true, calendar: "personal" },
      ],
      trips: [],
      dates: [],
      money: [],
    };
    const items = buildDays(src, "2026-12-16", "2026-12-16", all).get("2026-12-16")!;
    expect(items.find((i) => i.eventId === "e1")?.dur).toBe(300);
    expect(dayLoad(items)).toBe(300 + 120 + 30);
    expect(loadLevel(450)).toBe("busy");
    expect(loadLevel(480)).toBe("packed");
    expect(loadLevel(120)).toBe("light");
  });
});
