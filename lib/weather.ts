// Weather from Open-Meteo (free, no key). Only rounded coordinates are sent.

export type Forecast = {
  current?: { time: string; temperature_2m: number; weather_code: number };
  hourly: { time: string[]; temperature_2m: number[]; precipitation_probability: (number | null)[]; weather_code: number[] };
  daily: { time: string[]; weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_probability_max: (number | null)[] };
};

export function forecastUrl(lat: number, lon: number) {
  const p = new URLSearchParams({
    latitude: lat.toFixed(2),
    longitude: lon.toFixed(2),
    current: "temperature_2m,weather_code",
    hourly: "temperature_2m,precipitation_probability,weather_code",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    temperature_unit: "fahrenheit",
    timezone: "America/Chicago",
    forecast_days: "4",
  });
  return `https://api.open-meteo.com/v1/forecast?${p}`;
}

export function geocodeUrl(name: string) {
  return `https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name, count: "5", language: "en", format: "json" })}`;
}

export function describe(code: number): { emoji: string; label: string } {
  if (code === 0) return { emoji: "☀️", label: "Clear" };
  if (code <= 2) return { emoji: "⛅", label: "Partly cloudy" };
  if (code === 3) return { emoji: "☁️", label: "Cloudy" };
  if (code === 45 || code === 48) return { emoji: "🌫️", label: "Fog" };
  if (code >= 51 && code <= 57) return { emoji: "🌦️", label: "Drizzle" };
  if (code >= 61 && code <= 67) return { emoji: "🌧️", label: "Rain" };
  if (code >= 71 && code <= 77) return { emoji: "❄️", label: "Snow" };
  if (code >= 80 && code <= 82) return { emoji: "🌦️", label: "Showers" };
  if (code === 85 || code === 86) return { emoji: "🌨️", label: "Snow showers" };
  if (code >= 95) return { emoji: "⛈️", label: "Storms" };
  return { emoji: "🌡️", label: "" };
}

const hourOf = (t: string) => Number(t.slice(11, 13));
const dayOf = (t: string) => t.slice(0, 10);
const clock = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? "a" : "p"}`;
const weekday = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });

export type WeatherSummary = {
  now: number | null;
  emoji: string;
  label: string;
  hi: number;
  lo: number;
  rain: number; // today's max chance, %
  notes: string[]; // plain-language heads-ups
};

/**
 * Summarize for "now" (Chicago local "YYYY-MM-DDTHH:MM"). Heads-ups:
 * - first freeze in the next 3 days ("shut off the outdoor faucets")
 * - today's best dry, mild 2+ hour window for being outside
 * - rain likely today
 */
export function summarize(f: Forecast, nowLocal: string): WeatherSummary {
  const today = dayOf(nowLocal);
  const nowH = hourOf(nowLocal);
  const di = Math.max(0, f.daily.time.indexOf(today));
  const code = f.current?.weather_code ?? f.daily.weather_code[di];
  const d = describe(code);
  const rain = f.daily.precipitation_probability_max[di] ?? 0;
  const notes: string[] = [];

  // Freeze: first hour at or below 32°F from now through the next 72 hours.
  const start = f.hourly.time.findIndex((t) => dayOf(t) === today && hourOf(t) === nowH);
  const from = start < 0 ? 0 : start;
  for (let i = from; i < Math.min(f.hourly.time.length, from + 72); i++) {
    const temp = f.hourly.temperature_2m[i];
    if (temp <= 32) {
      const t = f.hourly.time[i];
      const day = dayOf(t);
      const h = hourOf(t);
      // An early-morning freeze belongs to the night before.
      const nightOf = h < 10 ? f.hourly.time[Math.max(0, i - 12)].slice(0, 10) : day;
      const when = nightOf === today ? (h >= 10 && day === today && h < 17 ? "today" : "tonight") : `${weekday(nightOf)} night`;
      const lowest = Math.round(Math.min(...f.hourly.temperature_2m.slice(i, Math.min(i + 14, f.hourly.temperature_2m.length))));
      notes.push(`🥶 Freezing ${when} (${lowest}°). Shut off the outdoor faucets.`);
      break;
    }
  }

  // Best outdoor window today: 2+ dry, mild hours between now and 8pm.
  type Run = { s: number; e: number; temps: number[] };
  let best: Run | null = null;
  let run: Run | null = null;
  for (let i = 0; i < f.hourly.time.length; i++) {
    const t = f.hourly.time[i];
    if (dayOf(t) !== today) continue;
    const h = hourOf(t);
    if (h <= nowH || h < 7 || h >= 20) {
      run = null;
      continue;
    }
    const temp = f.hourly.temperature_2m[i];
    const ok = temp >= 50 && temp <= 85 && (f.hourly.precipitation_probability[i] ?? 0) <= 20 && f.hourly.weather_code[i] < 51;
    if (ok) {
      const cur: Run = run ? { s: run.s, e: h + 1, temps: [...run.temps, temp] } : { s: h, e: h + 1, temps: [temp] };
      run = cur;
      if (cur.e - cur.s >= 2 && (!best || cur.e - cur.s > best.e - best.s)) best = cur;
    } else run = null;
  }
  if (best) {
    const avg = Math.round(best.temps.reduce((a, b) => a + b, 0) / best.temps.length);
    notes.push(`🚶 Nice out ${clock(best.s)}–${clock(best.e)} (${avg}°, dry). Good for a walk or a round.`);
  }

  if (rain >= 60) notes.push(`☔ Rain likely today (${rain}%).`);

  return {
    now: f.current ? Math.round(f.current.temperature_2m) : null,
    emoji: d.emoji,
    label: d.label,
    hi: Math.round(f.daily.temperature_2m_max[di]),
    lo: Math.round(f.daily.temperature_2m_min[di]),
    rain,
    notes,
  };
}
