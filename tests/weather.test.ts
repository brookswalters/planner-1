import { describe as group, expect, it } from "vitest";
import { forecastUrl, summarize, type Forecast } from "@/lib/weather";

/** Build a 3-day hourly forecast from a temperature function. */
function make(temp: (day: number, h: number) => number, rain: (day: number, h: number) => number = () => 0): Forecast {
  const days = ["2026-12-14", "2026-12-15", "2026-12-16"];
  const time: string[] = [];
  const t: number[] = [];
  const p: number[] = [];
  const c: number[] = [];
  days.forEach((d, di) => {
    for (let h = 0; h < 24; h++) {
      time.push(`${d}T${String(h).padStart(2, "0")}:00`);
      t.push(temp(di, h));
      p.push(rain(di, h));
      c.push(rain(di, h) > 50 ? 61 : 1);
    }
  });
  return {
    current: { time: "2026-12-14T10:00", temperature_2m: temp(0, 10), weather_code: 1 },
    hourly: { time, temperature_2m: t, precipitation_probability: p, weather_code: c },
    daily: {
      time: days,
      weather_code: [1, 1, 1],
      temperature_2m_max: days.map((_, di) => Math.max(...t.slice(di * 24, di * 24 + 24))),
      temperature_2m_min: days.map((_, di) => Math.min(...t.slice(di * 24, di * 24 + 24))),
      precipitation_probability_max: days.map((_, di) => Math.max(...p.slice(di * 24, di * 24 + 24))),
    },
  };
}

group("weather summary", () => {
  it("finds a nice window and no freeze", () => {
    const s = summarize(make((_, h) => (h >= 12 && h < 17 ? 64 : 45)), "2026-12-14T10:30");
    expect(s.now).toBe(45);
    expect(s.notes).toEqual(["🚶 Nice out 12p–5p (64°, dry). Good for a walk or a round."]);
  });
  it("warns about a freeze tonight", () => {
    const s = summarize(make((d, h) => (d === 1 && h < 8 ? 28 : 40)), "2026-12-14T15:00");
    expect(s.notes[0]).toBe("🥶 Freezing tonight (28°). Shut off the outdoor faucets.");
  });
  it("names a later night", () => {
    const s = summarize(make((d, h) => (d === 2 && h < 7 ? 30 : 40)), "2026-12-14T09:00");
    expect(s.notes[0]).toBe("🥶 Freezing Tue night (30°). Shut off the outdoor faucets.");
  });
  it("rain likely, no window when wet", () => {
    const s = summarize(make(() => 60, (d) => (d === 0 ? 80 : 0)), "2026-12-14T08:00");
    expect(s.notes).toEqual(["☔ Rain likely today (80%)."]);
    expect(s.rain).toBe(80);
  });
  it("rounds coordinates in the request", () => {
    expect(forecastUrl(41.878113, -87.629799)).toContain("latitude=41.88&longitude=-87.63");
  });
});
