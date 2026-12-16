"use client";
import { useEffect, useMemo, useState } from "react";
import { ENERGY_WORDS, MOODS, MOOD_WORDS, compare } from "@/lib/habits";
import { ctDateOf, ctMinutesOf, addDays } from "@/lib/time";
import { MoodPicker } from "./CheckinTile";
import { useCheckins } from "./useCheckins";

const DAYS = 90;
// One hue each, light → dark, for 1–5.
const MOOD_STEPS = ["bg-green-100", "bg-green-200", "bg-green-400", "bg-green-600", "bg-green-800"];
const ENERGY_STEPS = ["bg-amber-100", "bg-amber-200", "bg-amber-400", "bg-amber-600", "bg-amber-800"];

type Facts = { sleep: Map<string, number>; gym: Set<string>; busy: Map<string, number> };

/** Health → Mood: check in, the last 30 days, and how mood and energy line up with sleep, the gym and busy days. */
export function MoodTab() {
  const c = useCheckins(DAYS);
  const [facts, setFacts] = useState<Facts | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const today = c.today;
  const pick = day ?? today;

  useEffect(() => {
    let live = true;
    const from = addDays(today, -DAYS);
    Promise.all([
      c.supabase.from("health_daily").select("day, sleep_min").gte("day", from),
      c.supabase.from("gym_workouts").select("day").gte("day", from),
      c.supabase.from("tasks").select("plan_date, duration_min, status").gte("plan_date", from).lte("plan_date", today).neq("status", "dropped").limit(5000),
      c.supabase.from("events_cache").select("start_at, end_at, all_day").gte("start_at", from + "T00:00:00Z").limit(5000),
    ]).then(([s, g, t, e]) => {
      if (!live) return;
      const busy = new Map<string, number>();
      const addMin = (d: string, m: number) => busy.set(d, (busy.get(d) ?? 0) + m);
      for (const x of (t.data ?? []) as { plan_date: string; duration_min: number | null }[]) addMin(x.plan_date, x.duration_min || 30);
      for (const x of (e.data ?? []) as { start_at: string; end_at: string | null; all_day: boolean }[]) {
        if (x.all_day || !x.end_at) continue;
        addMin(ctDateOf(x.start_at), Math.max(0, (Date.parse(x.end_at) - Date.parse(x.start_at)) / 60000));
      }
      setFacts({
        sleep: new Map(((s.data ?? []) as { day: string; sleep_min: number | null }[]).filter((x) => x.sleep_min).map((x) => [x.day, x.sleep_min!])),
        gym: new Set(((g.data ?? []) as { day: string }[]).map((x) => x.day)),
        busy,
      });
    });
    return () => {
      live = false;
    };
  }, [c.supabase, today]);

  const rows = useMemo(() => c.rows ?? [], [c.rows]);
  const row = rows.find((r) => r.day === pick);
  const last30 = Array.from({ length: 30 }, (_, i) => addDays(today, i - 29));
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const avg = (from: number, to: number, k: "mood" | "energy") => {
    const xs = rows.filter((r) => r.day > addDays(today, -from) && r.day <= addDays(today, -to) && r[k] != null).map((r) => r[k]!);
    return xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null;
  };
  const lines = facts
    ? [
        { label: "Nights with 7+ hours of sleep", cmp: compare(rows, (d) => (facts.sleep.has(d) ? facts.sleep.get(d)! >= 420 : null)), hint: "Sleep comes from Sleep & steps." },
        { label: "Gym days", cmp: compare(rows, (d) => facts.gym.has(d)), hint: "From workouts you log in Gym." },
        { label: "Busy days (5+ hours planned)", cmp: compare(rows, (d) => (facts.busy.get(d) ?? 0) >= 300), hint: "Meetings plus tasks planned that day." },
      ]
    : [];
  const word = (n: number | null) => (n == null ? "–" : n.toFixed(1));
  const nowMin = typeof window === "undefined" ? 0 : ctMinutesOf(new Date());

  if (!c.ready) return <p className="card p-4 text-stone-600 dark:text-stone-300">Run <code>supabase/migrations/20270116000000_habits_routines_docs.sql</code> to turn on check-ins.</p>;
  return (
    <div className="space-y-4">
      <section className="card space-y-3 p-4" aria-label="Check in">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto font-semibold">{pick === today ? (nowMin < 12 * 60 ? "How are you starting today?" : "How was today?") : `How was ${new Date(pick + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long" })}?`}</h2>
          <input
            type="date"
            className="input min-h-10 w-auto py-1 text-sm"
            value={pick}
            max={today}
            onChange={(e) => e.target.value && setDay(e.target.value)}
            aria-label="Day to check in for"
          />
        </div>
        <MoodPicker mood={row?.mood ?? null} energy={row?.energy ?? null} onPick={(p) => c.save(pick, p)} />
        <NoteBox key={pick} initial={row?.note ?? ""} onSave={(note) => c.save(pick, { note: note.trim() || null })} />
      </section>

      <section className="card p-4" aria-label="Last 30 days">
        <div className="mb-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2 className="mr-auto text-sm font-semibold uppercase tracking-wide text-stone-500">Last 30 days</h2>
          <span className="text-sm text-stone-500">
            This week: mood {word(avg(7, 0, "mood"))}, energy {word(avg(7, 0, "energy"))} · week before: {word(avg(14, 7, "mood"))}, {word(avg(14, 7, "energy"))}
          </span>
        </div>
        {(["mood", "energy"] as const).map((k) => (
          <div key={k} className="mb-2 flex items-center gap-2" aria-hidden>
            <span className="w-14 shrink-0 text-xs text-stone-500">{k === "mood" ? "Mood" : "Energy"}</span>
            <div className="grid flex-1 grid-cols-[repeat(30,minmax(0,1fr))] gap-[2px]">
              {last30.map((d) => {
                const v = byDay.get(d)?.[k];
                return (
                  <span
                    key={d}
                    title={`${d.slice(5)}: ${v ? (k === "mood" ? MOOD_WORDS : ENERGY_WORDS)[v - 1] : "no check-in"}`}
                    className={`h-6 rounded-sm ${v ? (k === "mood" ? MOOD_STEPS : ENERGY_STEPS)[v - 1] : "bg-stone-100 dark:bg-stone-800"} ${d === today ? "ring-1 ring-stone-900 dark:ring-white" : ""}`}
                  />
                );
              })}
            </div>
          </div>
        ))}
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-500" aria-hidden>
          <span className="flex items-center gap-1">
            Light = low <span className="inline-block h-3 w-3 rounded-sm bg-green-100" />
            <span className="inline-block h-3 w-3 rounded-sm bg-green-800" /> dark = high
          </span>
          <span>Grey = no check-in</span>
        </div>
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-stone-500">As a table</summary>
          <table className="mt-2 w-full text-left text-sm">
            <thead>
              <tr className="text-stone-500">
                <th className="py-1 font-medium">Day</th>
                <th className="py-1 font-medium">Mood</th>
                <th className="py-1 font-medium">Energy</th>
                <th className="py-1 font-medium">Note</th>
              </tr>
            </thead>
            <tbody>
              {[...last30]
                .reverse()
                .filter((d) => byDay.has(d))
                .map((d) => {
                  const r = byDay.get(d)!;
                  return (
                    <tr key={d} className="border-t border-stone-100 dark:border-stone-800">
                      <td className="tnum py-1">{d.slice(5)}</td>
                      <td className="py-1">{r.mood ? `${MOODS[r.mood - 1]} ${MOOD_WORDS[r.mood - 1]}` : "–"}</td>
                      <td className="py-1">{r.energy ? ENERGY_WORDS[r.energy - 1] : "–"}</td>
                      <td className="py-1 text-stone-500">{r.note ?? ""}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </details>
      </section>

      <section className="card p-4" aria-label="What lines up">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">What lines up</h2>
        <p className="mb-2 mt-1 text-sm text-stone-500">Average mood and energy (1–5) on those days vs other days, over the last {DAYS} days.</p>
        <ul className="divide-y divide-stone-100 dark:divide-stone-800">
          {lines.map((l) => (
            <li key={l.label} className="py-2">
              <div className="font-medium">{l.label}</div>
              {l.cmp ? (
                <p className="text-sm text-stone-600 dark:text-stone-300">
                  Mood <strong className="tnum">{word(l.cmp.mood[0])}</strong> vs {word(l.cmp.mood[1])} · energy <strong className="tnum">{word(l.cmp.energy[0])}</strong> vs{" "}
                  {word(l.cmp.energy[1])}
                  <span className="text-stone-400">
                    {" "}
                    ({l.cmp.days[0]} vs {l.cmp.days[1]} days)
                  </span>
                </p>
              ) : (
                <p className="text-sm text-stone-500">Not enough days yet: needs 3 check-ins on each side. {l.hint}</p>
              )}
            </li>
          ))}
          {!facts && <li className="py-2 text-sm text-stone-500">Loading…</li>}
        </ul>
      </section>
      <p className="text-xs text-stone-500">Private to you. Never sent to Claude or shared.</p>
    </div>
  );
}

function NoteBox({ initial, onSave }: { initial: string; onSave: (s: string) => void }) {
  const [note, setNote] = useState(initial);
  const [saved, setSaved] = useState(false);
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(note);
        setSaved(true);
      }}
    >
      <input
        className="input min-w-0 flex-1"
        value={note}
        maxLength={500}
        onChange={(e) => {
          setSaved(false);
          setNote(e.target.value);
        }}
        placeholder="A word about why (optional)"
        aria-label="Note"
      />
      <button className="btn-outline">{saved ? "Saved" : "Save"}</button>
    </form>
  );
}
