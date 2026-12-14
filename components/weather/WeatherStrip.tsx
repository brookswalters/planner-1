"use client";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { forecastUrl, summarize, type Forecast, type WeatherSummary } from "@/lib/weather";

const CACHE = "lifehub:weather:v1";
const FRESH_MS = 30 * 60_000;

function chicagoNow() {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** Today's weather plus heads-ups (freeze, nice window, rain). Hidden until a location is set in Settings. */
export function WeatherStrip({ compact = false }: { compact?: boolean }) {
  const { profile } = useData();
  const lat = profile?.weather_lat;
  const lon = profile?.weather_lon;
  const [w, setW] = useState<WeatherSummary | null>(null);

  useEffect(() => {
    if (lat == null || lon == null) return;
    const key = `${Number(lat).toFixed(2)},${Number(lon).toFixed(2)}`;
    let cancelled = false;
    const show = (f: Forecast) => !cancelled && setW(summarize(f, chicagoNow()));
    try {
      const c = JSON.parse(localStorage.getItem(CACHE) ?? "null");
      if (c?.key === key && c.forecast) {
        show(c.forecast);
        if (Date.now() - c.at < FRESH_MS) return;
      }
    } catch {}
    fetch(forecastUrl(Number(lat), Number(lon)))
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((f: Forecast) => {
        show(f);
        try {
          localStorage.setItem(CACHE, JSON.stringify({ key, at: Date.now(), forecast: f }));
        } catch {}
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [lat, lon]);

  if (lat == null || lon == null || !w) return null;

  return (
    <section className={`card ${compact ? "px-4 py-3" : "p-4"}`} aria-label="Weather">
      <div className="flex items-center gap-3">
        <span className="text-3xl leading-none" aria-hidden>
          {w.emoji}
        </span>
        <div className="flex-1">
          <div className="text-lg font-semibold tnum">
            {w.now !== null ? `${w.now}°` : ""} <span className="text-base font-normal text-stone-500">{w.label}</span>
          </div>
          <div className="text-sm text-stone-500 tnum">
            H {w.hi}° · L {w.lo}°{w.rain >= 20 ? ` · ${w.rain}% rain` : ""}
            {profile?.weather_place ? ` · ${profile.weather_place}` : ""}
          </div>
        </div>
      </div>
      {w.notes.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm">
          {w.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
