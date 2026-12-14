import { describe, expect, it } from "vitest";
import { clampCap, inQuiet, minutesOf, scheduledState } from "@/lib/notify-rules";

describe("notification rules", () => {
  it("parses times", () => {
    expect(minutesOf("07:30:00")).toBe(450);
    expect(minutesOf("21:05")).toBe(1265);
    expect(minutesOf(null)).toBeNull();
  });
  it("quiet hours overnight", () => {
    expect(inQuiet(22 * 60, "21:30", "07:00")).toBe(true);
    expect(inQuiet(3 * 60, "21:30", "07:00")).toBe(true);
    expect(inQuiet(7 * 60, "21:30", "07:00")).toBe(false);
    expect(inQuiet(12 * 60, "21:30", "07:00")).toBe(false);
  });
  it("quiet hours same day, and off", () => {
    expect(inQuiet(13 * 60, "12:00", "14:00")).toBe(true);
    expect(inQuiet(14 * 60, "12:00", "14:00")).toBe(false);
    expect(inQuiet(13 * 60, null, "14:00")).toBe(false);
    expect(inQuiet(13 * 60, "09:00", "09:00")).toBe(false);
  });
  it("scheduled window", () => {
    expect(scheduledState(7 * 60, "08:00")).toBe("early");
    expect(scheduledState(8 * 60, "08:00:00")).toBe("due");
    expect(scheduledState(10 * 60, "08:00")).toBe("due");
    expect(scheduledState(10 * 60 + 1, "08:00")).toBe("missed");
    expect(scheduledState(9 * 60, null)).toBe("off");
  });
  it("cap never exceeds 4", () => {
    expect(clampCap(9)).toBe(4);
    expect(clampCap(0)).toBe(1);
    expect(clampCap(null)).toBe(4);
    expect(clampCap(2)).toBe(2);
  });
});
