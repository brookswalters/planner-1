import { describe, expect, it } from "vitest";
import { meetingKey } from "@/lib/meetings";

describe("meetingKey", () => {
  it("matches the same meeting however it's spaced or capitalized", () => {
    expect(meetingKey("  RTC   Sync ")).toBe("rtc sync");
    expect(meetingKey("rtc sync")).toBe(meetingKey("RTC Sync"));
    expect(meetingKey(null)).toBe("");
  });
});
