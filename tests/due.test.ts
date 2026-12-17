import { describe, expect, it } from "vitest";
import { dueLabel, dueOnDay, isDayDeadline, moveDue } from "@/lib/due";
import { ctDateOf, ctMinutesOf, ctToISO } from "@/lib/time";

const today = "2026-12-16"; // a Wednesday

describe("due dates", () => {
  it("a day deadline is 11:59 PM Central that day", () => {
    const d = dueOnDay("2026-12-18");
    expect([ctDateOf(d), ctMinutesOf(d), isDayDeadline(d)]).toEqual(["2026-12-18", 23 * 60 + 59, true]);
    expect(isDayDeadline(ctToISO("2026-12-18", 17 * 60))).toBe(false);
  });

  it("labels by how close it is", () => {
    expect(dueLabel(dueOnDay("2026-12-16"), today)).toEqual({ text: "Due today", tone: "soon" });
    expect(dueLabel(dueOnDay("2026-12-17"), today)).toEqual({ text: "Due tomorrow", tone: "soon" });
    expect(dueLabel(dueOnDay("2026-12-18"), today)).toEqual({ text: "Due Fri", tone: "later" });
    expect(dueLabel(dueOnDay("2026-12-24"), today)).toEqual({ text: "Due Dec 24", tone: "later" });
    expect(dueLabel(ctToISO("2026-12-18", 17 * 60), today).text).toBe("Due Fri · 5p");
    expect(dueLabel(dueOnDay("2026-12-14"), today)).toEqual({ text: "Overdue · was due Dec 14", tone: "late" });
  });

  it("moving a deadline keeps its time", () => {
    const at = moveDue(ctToISO("2026-12-18", 17 * 60), "2026-12-21");
    expect([ctDateOf(at), ctMinutesOf(at)]).toEqual(["2026-12-21", 17 * 60]);
    expect(isDayDeadline(moveDue(null, "2026-12-21"))).toBe(true);
  });
});
