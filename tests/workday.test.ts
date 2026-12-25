import { describe, expect, it } from "vitest";
import { DEFAULT_SCHEDULE, clock, lunchSpan, nextOnCall, nextPatch, nthWeekday, onCallDay, openSpans, patchDays, planDay, type WorkSchedule } from "@/lib/workday";
import type { Task } from "@/lib/types";

const S: WorkSchedule = { ...DEFAULT_SCHEDULE, oncall_next: "2026-12-28", patch_next: "2027-01-17" };
let k = 0;
const T = (o: Partial<Task>): Task =>
  ({ id: `t${k++}`, user_id: "u", title: "Task", notes: null, area: "work", status: "todo", priority: 2, plan_date: "2027-01-05", start_at: null, duration_min: 30, due_at: null, rollover_count: 0, source: null, notion_page_id: null, completed_at: null, created_at: `2027-01-01T00:00:0${k % 10}Z`, updated_at: "", ...o }) as Task;

describe("on-call rotation", () => {
  it("every 3 weeks from Monday Dec 28, Monday through Sunday", () => {
    expect(onCallDay(S, "2026-12-28")).toBe("starts");
    expect(onCallDay(S, "2026-12-30")).toBe("on");
    expect(onCallDay(S, "2027-01-03")).toBe("ends");
    expect(onCallDay(S, "2027-01-04")).toBeNull();
    expect(onCallDay(S, "2027-01-18")).toBe("starts");
    expect(onCallDay(S, "2026-12-07")).toBe("starts"); // works backwards too
    expect(nextOnCall(S, "2027-01-05")).toBe("2027-01-18");
    expect(onCallDay({ ...S, oncall_next: null }, "2026-12-28")).toBeNull();
  });
  it("swaps win over the rotation", () => {
    const sw = { ...S, oncall_skip: ["2027-12-20"], oncall_extra: ["2027-01-11"] };
    expect(onCallDay(S, "2027-12-22")).toBe("on");
    expect(onCallDay(sw, "2027-12-22")).toBeNull();
    expect(onCallDay(sw, "2027-01-11")).toBe("starts");
    expect(nextOnCall(sw, "2027-01-05")).toBe("2027-01-11");
    expect(nextOnCall({ ...sw, oncall_next: null }, "2027-01-05")).toBe("2027-01-11");
  });
});

describe("patching", () => {
  it("3rd Sunday every 3 months from the next one", () => {
    expect(nthWeekday("2027-01", 3, 0)).toBe("2027-01-17");
    expect(patchDays(S, "2027-01-01", "2027-12-31")).toEqual(["2027-01-17", "2027-04-18", "2027-07-18", "2027-10-17"]);
    expect(nextPatch(S, "2027-01-18")).toBe("2027-04-18");
    const exact = { ...S, patch_dates: ["2027-03-21", "2027-01-24"] };
    expect(patchDays(exact, "2027-01-01", "2027-12-31")).toEqual(["2027-01-24", "2027-03-21"]);
    expect(nextPatch(exact, "2027-01-25")).toBe("2027-03-21");
  });
});

describe("open time and the plan", () => {
  it("open spans and lunch", () => {
    expect(openSpans(480, 960, [{ start: 540, end: 600 }, { start: 590, end: 630 }])).toEqual([{ start: 480, end: 540 }, { start: 630, end: 960 }]);
    expect(lunchSpan(S, [])).toEqual({ start: 720, end: 750 });
    expect(lunchSpan(S, [{ start: 700, end: 760 }])).toEqual({ start: 780, end: 810 }); // a meeting over noon: next open half hour
    expect(lunchSpan(S, [{ start: 720, end: 750 }])).toEqual({ start: 750, end: 780 });
    expect(clock(510)).toBe("8:30 AM");
    expect(clock(13 * 60)).toBe("1 PM");
  });
  it("fits work tasks around meetings and lunch, home tasks after work, by priority", () => {
    const busy = [{ start: 8 * 60, end: 9 * 60 }]; // standup-ish block
    const tasks = [
      T({ title: "Report", priority: 1, duration_min: 90 }),
      T({ title: "Tickets", priority: 2, duration_min: 60 }),
      T({ title: "Groceries", area: "personal", priority: 1, duration_min: 45 }),
      T({ title: "Already set", start_at: "2027-01-05T15:00:00Z" }),
      T({ title: "Done", status: "done" }),
    ];
    const p = planDay(tasks, busy, S);
    const at = Object.fromEntries(p.placed.map((x) => [x.task.title, clock(x.start)]));
    expect(at).toEqual({ Report: "9 AM", Tickets: "10:30 AM", Groceries: "4 PM" });
    expect(p.lunch).toEqual({ start: 720, end: 750 });
    expect(p.left).toEqual([]);
  });
  it("starts from now, and a light day leaves room", () => {
    const tasks = Array.from({ length: 12 }, (_, i) => T({ title: `W${i}`, duration_min: 60 }));
    const full = planDay(tasks, [], S, { now: 13 * 60 + 5 });
    expect(clock(full.placed[0].start)).toBe("1:15 PM");
    const normal = planDay(tasks, [], S);
    const light = planDay(tasks, [], S, { light: true });
    expect(light.placed.length).toBeLessThan(normal.placed.length);
    expect(light.left.length).toBeGreaterThan(0);
  });
  it("a day off puts work tasks in the open day too", () => {
    const p = planDay([T({ title: "Patch prep", duration_min: 60 })], [], S, { workday: false });
    expect(clock(p.placed[0].start)).toBe("9 AM");
    expect(p.lunch).toBeNull();
  });
});
