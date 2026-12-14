"use client";
import { useState } from "react";
import { useData } from "@/components/DataProvider";
import { geocodeUrl } from "@/lib/weather";

type Place = { name: string; admin1?: string; latitude: number; longitude: number };

export function WeatherCard() {
  const { profile, saveProfile } = useData();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Place[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const set = profile?.weather_lat != null;

  const pick = async (lat: number, lon: number, place: string) => {
    const err = await saveProfile({ weather_lat: Math.round(lat * 100) / 100, weather_lon: Math.round(lon * 100) / 100, weather_place: place });
    setMsg(err ? "Run the latest SQL update in Supabase first." : null);
    setResults(null);
    setQ("");
    localStorage.removeItem("lifehub:weather:v1");
  };

  const search = async () => {
    if (!q.trim()) return;
    setMsg(null);
    try {
      const j = await fetch(geocodeUrl(q.trim())).then((r) => r.json());
      setResults((j.results as Place[]) ?? []);
    } catch {
      setMsg("Couldn't search right now.");
    }
  };

  return (
    <section className="card p-4">
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">Weather</h2>
      <p className="mb-3 text-stone-600 dark:text-stone-400">
        {set ? (
          <>
            Showing weather for <strong>{profile?.weather_place ?? "your spot"}</strong> on Today, with freeze and nice-weather heads-ups.
          </>
        ) : (
          "Add your town to see the forecast on Today, plus freeze warnings and nice-weather windows."
        )}
      </p>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
      >
        <input className="input" placeholder="Town or ZIP" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Town for weather" />
        <button className="btn-outline" type="submit">
          Find
        </button>
      </form>
      {results && (
        <ul className="mt-2 divide-y divide-stone-100 dark:divide-stone-800">
          {results.length === 0 && <li className="py-2 text-sm text-stone-500">No matches.</li>}
          {results.map((r) => {
            const label = [r.name, r.admin1].filter(Boolean).join(", ");
            return (
              <li key={`${r.latitude},${r.longitude}`}>
                <button className="min-h-11 w-full text-left" onClick={() => pick(r.latitude, r.longitude, label)}>
                  {label}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-2 flex gap-2">
        <button
          className="btn-ghost text-sm"
          onClick={() =>
            navigator.geolocation?.getCurrentPosition(
              (p) => pick(p.coords.latitude, p.coords.longitude, "Near you"),
              () => setMsg("Location is off for this app. Search for your town instead."),
              { maximumAge: 3600_000, timeout: 10_000 },
            )
          }
        >
          📍 Use my location
        </button>
        {set && (
          <button className="btn-ghost text-sm text-stone-500" onClick={() => saveProfile({ weather_lat: null, weather_lon: null, weather_place: null })}>
            Turn off
          </button>
        )}
      </div>
      {msg && <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">{msg}</p>}
      <p className="mt-2 text-xs text-stone-400">Only a rounded location is sent to Open-Meteo, the free weather service.</p>
    </section>
  );
}
