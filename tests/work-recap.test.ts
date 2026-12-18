import { describe, expect, it } from "vitest";
import { weekRecapText, winSuggestions } from "@/lib/work";

describe("weekRecapText", () => {
  it("groups done tasks by project and lists the rest", () => {
    const t = weekRecapText({
      label: "Week of Dec 14",
      done: [
        { title: "Fix report", project: null },
        { title: "Map fields", project: "Launch" },
        { title: "Test import", project: "Launch" },
      ],
      wins: [{ text: "Shipped the import" }],
      openActions: [{ title: "Send notes", meeting: "Weekly sync" }],
      meetings: [
        { title: "Weekly sync", count: 2 },
        { title: "Planning", count: 1 },
      ],
      oncall: 1,
    });
    expect(t).toBe(
      [
        "Week of Dec 14",
        "3 tasks done · 3 meetings · 1 on-call fix",
        "",
        "Done",
        "Launch:",
        "  - Map fields",
        "  - Test import",
        "- Fix report",
        "",
        "Wins",
        "- Shipped the import",
        "",
        "Meetings",
        "- Weekly sync (×2)",
        "- Planning",
        "",
        "Still open",
        "- Send notes (from Weekly sync)",
      ].join("\n"),
    );
  });
  it("handles an empty week", () => {
    expect(weekRecapText({ label: "Week of Dec 7", done: [], wins: [], openActions: [], meetings: [], oncall: 0 })).toBe("Week of Dec 7\n0 tasks done");
  });
});

describe("win suggestions", () => {
  const t = (id: string, title: string, at: string) => ({ id, title, completed_at: at });
  it("skips logged, waved off and tiny ones, newest first, up to 5", () => {
    const done = [
      t("1", "Fix the export report", "2026-12-17T15:00:00Z"),
      t("2", "Ship pricing page", "2026-12-18T15:00:00Z"),
      t("3", "ok", "2026-12-18T16:00:00Z"),
      t("4", "Call vendor", "2026-12-16T15:00:00Z"),
      ...["a", "b", "c", "d", "e"].map((x, i) => t("x" + x, "Task " + x, `2026-12-1${i}T10:00:00Z`)),
    ];
    const out = winSuggestions(done, [{ text: "Fixed: fix the EXPORT report!" }], ["4"]);
    expect(out.map((x) => x.id)).toEqual(["2", "xe", "xd", "xc", "xb"]);
  });
});
