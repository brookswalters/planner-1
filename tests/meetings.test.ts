import { describe, expect, it } from "vitest";
import { meetingKey, isOneOnOne } from "@/lib/meetings";

describe("meetingKey", () => {
  it("matches the same meeting however it's spaced or capitalized", () => {
    expect(meetingKey("  RTC   Sync ")).toBe("rtc sync");
    expect(meetingKey("rtc sync")).toBe(meetingKey("RTC Sync"));
    expect(meetingKey(null)).toBe("");
  });
});

describe("isOneOnOne", () => {
  it("spots 1 on 1 meetings", () => {
    for (const t of ["1:1 with Sam", "Weekly 1 on 1", "Sam / Alex 1-on-1", "1on1", "One-on-one", "Sam 1-1"]) expect(isOneOnOne(t), t).toBe(true);
    for (const t of ["Standup", "Q1 planning", "10:15 sync", "Team 11 review", "Sprint 1 retro"]) expect(isOneOnOne(t), t).toBe(false);
  });
});
