import { describe, expect, it } from "vitest";
import { shotExtId, validateGymShot } from "@/lib/gym-shot";

describe("gym screenshot items", () => {
  it("cleans items and decides visit vs booking by date", () => {
    const out = validateGymShot(
      [
        { date: "2026-12-16", time: "18:00", title: "Spin 45", kind: "bike", minutes: 45, place: "Club", booked: false },
        { date: "2026-12-14", time: "25:00", title: " Sauna ", kind: "sauna", minutes: "15", place: "", booked: true },
        { date: "2026-12-15", time: null, title: "", kind: "zumba", minutes: 9999, place: null, booked: true },
        { date: "Dec 3", title: "x", kind: "lift" },
        null,
      ],
      "2026-12-15",
    );
    expect(out).toHaveLength(3);
    expect(out[0]).toEqual({ date: "2026-12-14", time: null, title: "Sauna", kind: "sauna", minutes: 15, place: null, booked: false });
    expect(out[1]).toMatchObject({ date: "2026-12-15", title: "Gym visit", kind: "other", minutes: null, booked: true });
    expect(out[2]).toMatchObject({ title: "Spin 45", booked: true });
  });
  it("one id per visit, whatever its type", () => {
    const a = shotExtId({ date: "2026-12-14", time: "08:00", title: "Gym  Visit" });
    expect(a).toBe(shotExtId({ date: "2026-12-14", time: "08:00", title: "gym visit" }));
    expect(a).not.toBe(shotExtId({ date: "2026-12-14", time: "09:00", title: "gym visit" }));
  });
});
