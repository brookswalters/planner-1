import { describe, expect, it } from "vitest";
import {
  groupByTag,
  isWorkday,
  matchIncident,
  minutesLabel,
  oncallStats,
  oneOnOneText,
  questionTaskTitle,
  reviewPeriods,
  reviewText,
  skillProgress,
  winsSince,
  type Incident,
  type Win,
} from "@/lib/work";

const win = (day: string, text: string, tags: Win["tags"] = [], at = "12"): Win => ({
  id: `${day}-${text}`,
  day,
  text,
  tags,
  created_at: `${day}T${at}:00:00Z`,
});
const inc = (happened_on: string, p: Partial<Incident> = {}): Incident => ({
  id: happened_on,
  happened_on,
  system: "WMS",
  system_other: null,
  symptom: "Pick tickets not printing",
  root_cause: "SSRS subscription stuck",
  fix: "Restarted the report server",
  minutes: 45,
  ...p,
});

describe("work helpers", () => {
  it("knows workdays", () => {
    expect(isWorkday("2026-12-14")).toBe(true); // Monday
    expect(isWorkday("2026-12-18")).toBe(true); // Friday
    expect(isWorkday("2026-12-19")).toBe(false);
    expect(isWorkday("2026-12-20")).toBe(false);
  });

  it("labels minutes", () => {
    expect(minutesLabel(45)).toBe("45 min");
    expect(minutesLabel(120)).toBe("2 h");
    expect(minutesLabel(90)).toBe("1 h 30 min");
    expect(minutesLabel(null)).toBe("");
  });

  it("picks wins since the last 1:1, oldest first", () => {
    const wins = [win("2026-12-10", "C"), win("2026-12-01", "A"), win("2026-12-03", "B"), win("2026-12-03", "B2", [], "15")];
    expect(winsSince(wins, "2026-12-01").map((w) => w.text)).toEqual(["B", "B2", "C"]);
    expect(winsSince(wins, null)).toHaveLength(4);
  });

  it("writes the 1:1 text with on-call fixes", () => {
    const text = oneOnOneText(
      [win("2026-12-08", "Fixed the pick-ticket report", ["report"]), win("2026-11-20", "old")],
      [inc("2026-12-09"), inc("2026-11-01")],
      "2026-12-01",
      "Sam",
    );
    expect(text).toContain("Wins since my last 1:1 (Tue, Dec 1) · for Sam");
    expect(text).toContain("- Tue, Dec 8: Fixed the pick-ticket report [report]");
    expect(text).not.toContain("old");
    expect(text).toContain("On-call (1):");
    expect(text).toContain("- Wed, Dec 9 · WMS: Pick tickets not printing → Restarted the report server (45 min)");
    expect(oneOnOneText([], [], null, null)).toContain("- (none logged)");
  });

  it("builds review periods", () => {
    const p = reviewPeriods("2026-02-10");
    expect(p.map((x) => x.label)).toEqual(["Q1 2026", "Q4 2025", "2026", "2025"]);
    expect(p[0]).toMatchObject({ from: "2026-01-01", to: "2026-03-31" });
    expect(p[1]).toMatchObject({ from: "2025-10-01", to: "2025-12-31" });
    expect(reviewPeriods("2026-12-14")[0]).toMatchObject({ label: "Q4 2026", from: "2026-10-01", to: "2026-12-31" });
  });

  it("groups by tag and writes the review summary", () => {
    const wins = [
      win("2026-10-02", "Report A", ["report"]),
      win("2026-11-02", "Ticket + ERP", ["ticket", "ERP"]),
      win("2026-11-05", "Untagged"),
      win("2026-07-01", "Last quarter", ["report"]),
    ];
    const q4 = reviewPeriods("2026-12-14")[0];
    const g = groupByTag(wins, q4);
    expect(g.map((x) => [x.tag, x.wins.length])).toEqual([
      ["ticket", 1],
      ["report", 1],
      ["ERP", 1],
      ["other", 1],
    ]);
    const text = reviewText(wins, [inc("2026-11-03"), inc("2026-11-04", { system: "other", system_other: "VPN", minutes: 15 })], q4);
    expect(text.split("\n")[0]).toBe("Q4 2026: 3 wins, 2 on-call fixes (1 h total)");
    expect(text).toContain("Reports (1)\n- Report A");
    expect(text).toContain("On-call by system: WMS 1, VPN 1");
    expect(text).not.toContain("Last quarter");
  });

  it("summarises and searches the on-call log", () => {
    const list = [
      inc("2026-12-01"),
      inc("2026-12-05", { system: "M2K", symptom: "Invoices stuck", minutes: 15 }),
      inc("2026-12-06", { minutes: null }),
      inc("2026-01-01"),
    ];
    const s = oncallStats(list, "2026-09-15");
    expect(s).toEqual({ count: 3, avgMinutes: 30, top: { system: "WMS", count: 2 } });
    expect(matchIncident(list[0], "pick report")).toBe(true);
    expect(matchIncident(list[0], "wms printing")).toBe(true);
    expect(matchIncident(list[1], "pick")).toBe(false);
    expect(matchIncident(list[1], "")).toBe(true);
  });

  it("turns a question into a task title", () => {
    expect(questionTaskTitle({ title: " Lot tracking at the dock? ", who: "Receiving lead" })).toBe(
      "Ask Receiving lead: Lot tracking at the dock?",
    );
    expect(questionTaskTitle({ title: "Who owns returns?", who: null })).toBe("Find out: Who owns returns?");
  });

  it("tracks skill progress in step order", () => {
    const p = skillProgress([
      { id: "b", skill_id: "s", title: "Second", done_on: null, sort: 1 },
      { id: "a", skill_id: "s", title: "First", done_on: "2026-12-01", sort: 0 },
      { id: "c", skill_id: "s", title: "Third", done_on: null, sort: 2 },
    ]);
    expect(p).toMatchObject({ done: 1, total: 3 });
    expect(p.next?.title).toBe("Second");
  });
});
