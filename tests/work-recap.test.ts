import { describe, expect, it } from "vitest";
import { weekRecapText } from "@/lib/work";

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
