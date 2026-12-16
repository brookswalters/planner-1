import { describe, expect, it } from "vitest";
import { SOURCES, cleanQuery, matchedText, orFilter, snippet, taskHref } from "@/lib/search";

describe("search", () => {
  it("keeps PostgREST syntax out of the query", () => {
    expect(cleanQuery('  oil, (change)* "x" %_ ')).toBe("oil change x");
    expect(cleanQuery("a".repeat(100))).toHaveLength(60);
    expect(orFilter(["title", "notes"], "oil change")).toBe('title.ilike."%oil change%",notes.ilike."%oil change%"');
  });
  it("snippets around the match", () => {
    const t = "Ask the doctor about the knee pain that started after the long run last month and keeps coming back";
    const sn = snippet(t, "knee pain", 40);
    expect(sn).toContain("knee pain");
    expect(sn.startsWith("…")).toBe(true);
    expect(snippet("short", "x")).toBe("short");
  });
  it("shows the matching text only when the title didn't match", () => {
    const src = SOURCES.find((s) => s.id === "tasks")!;
    expect(matchedText(src, { title: "Call vet", notes: "ask about Hank's flea meds" }, "flea")).toContain("flea meds");
    expect(matchedText(src, { title: "Flea meds", notes: null }, "flea")).toBeNull();
  });
  it("task links", () => {
    expect(taskHref({ plan_date: "2026-12-16" }, "2026-12-16")).toBe("/today");
    expect(taskHref({ plan_date: null }, "2026-12-16")).toBe("/week");
    expect(taskHref({ plan_date: "2026-12-20" }, "2026-12-16")).toBe("/calendar");
  });
  it("every source has a unique id and at least one column", () => {
    expect(new Set(SOURCES.map((s) => s.id)).size).toBe(SOURCES.length);
    expect(SOURCES.every((s) => s.cols.length > 0)).toBe(true);
  });
});
