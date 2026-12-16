import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HELP, helpFor } from "@/lib/help";
import { NEWS, unseenNews } from "@/lib/whats-new";

describe("help", () => {
  it("every screen in the guide exists", () => {
    for (const t of HELP) for (const p of [...t.paths, ...(t.open ? [t.open] : [])]) expect(existsSync(`app/(app)${p}/page.tsx`), p).toBe(true);
  });
  it("every screen has a guide", () => {
    for (const p of ["/today", "/lists", "/week", "/calendar", "/goals", "/review", "/meals", "/home", "/house", "/pets", "/journal", "/media", "/trips", "/memories", "/people", "/money", "/work", "/play", "/pencil", "/settings", "/health", "/gym", "/car", "/search"])
      expect(helpFor(p), p).toBeDefined();
  });
  it("finds the screen's topic, including sub-pages", () => {
    expect(helpFor("/meals")?.id).toBe("meals");
    expect(helpFor("/settings")?.id).toBe("settings");
    expect(helpFor("/hank")?.id).toBe("pets");
    expect(helpFor("/nowhere")).toBeUndefined();
  });
  it("ids are unique", () => expect(new Set(HELP.map((t) => t.id)).size).toBe(HELP.length));
});

describe("what's new", () => {
  it("ids are unique and newest first", () => {
    expect(new Set(NEWS.map((n) => n.id)).size).toBe(NEWS.length);
    const dates = NEWS.map((n) => n.date);
    expect([...dates].sort().reverse()).toEqual(dates);
  });
  it("shows what came after the last one seen", () => {
    expect(unseenNews(NEWS[0].id)).toEqual([]);
    expect(unseenNews(NEWS[2].id).map((n) => n.id)).toEqual([NEWS[0].id, NEWS[1].id]);
    expect(unseenNews(null)).toEqual([NEWS[0]]); // first visit: just the latest
    expect(unseenNews("gone")).toEqual([NEWS[0]]);
  });
});
