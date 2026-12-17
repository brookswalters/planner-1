"use client";
import { useCallback, useEffect, useState } from "react";
import { DayPicker } from "@/components/calendar/DayPicker";
import { FREQS as ALL_FREQS, type EventSeries, type Freq, occursOn, repeatLabel, seriesDays } from "@/lib/event-series";
import { supabaseBrowser } from "@/lib/supabase/client";
import { prettyDate, todayCT } from "@/lib/time";

const FREQS: Freq[] = ALL_FREQS.filter((f) => f !== "once");

const clock = (t: string | null) => {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/** Repeating meetings made from calendar screenshots: change how often, set an end, or remove. */
export function RepeatingMeetings() {
  const supabase = supabaseBrowser();
  const [list, setList] = useState<EventSeries[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("event_series").select("id, calendar, title, start_time, end_time, all_day, freq, first_day, until, skips, moves, days").neq("freq", "once").order("start_time");
    setList(error ? [] : ((data as EventSeries[]) ?? []));
  }, [supabase]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const save = async (id: string, p: Partial<EventSeries>) => {
    setList((l) => l?.map((s) => (s.id === id ? { ...s, ...p } : s)) ?? null);
    await supabase.from("event_series").update(p).eq("id", id);
    await supabase.rpc("event_series_fill", { p_today: todayCT() });
  };
  const remove = async (id: string) => {
    setList((l) => l?.filter((s) => s.id !== id) ?? null);
    await supabase.from("event_series").delete().eq("id", id); // its meetings go with it
  };

  if (!list?.length) return null;
  return (
    <div className="mt-4 scroll-mt-20" id="repeating" aria-label="Repeating meetings" role="region">
      <h3 className="mb-1 text-sm font-semibold">Repeating meetings &amp; events</h3>
      <ul className="space-y-1">
        {list.map((s) => (
          <li key={s.id} className="rounded-xl bg-stone-50 p-3 dark:bg-stone-950">
            <button className="flex w-full items-center gap-3 text-left" onClick={() => setOpen(open === s.id ? null : s.id)} aria-expanded={open === s.id}>
              <span aria-hidden>{s.calendar === "work" ? "💼" : "🗓️"}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{s.title}</span>
                <span className="block text-xs text-stone-500">
                  {repeatLabel(s.freq, s.first_day, s.days)} · {s.all_day ? "All day" : `${clock(s.start_time)}–${clock(s.end_time)}`}
                  {s.until ? ` · until ${new Date(`${s.until}T12:00:00`).toLocaleDateString([], { month: "short", day: "numeric" })}` : ""}
                </span>
              </span>
              <span className="text-xs text-stone-400">{open === s.id ? "Done" : "Edit"}</span>
            </button>
            {open === s.id && (
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <label className="text-sm">
                  <span className="mb-1 block text-stone-500">Repeats</span>
                  <select className="input w-full" value={s.freq} onChange={(e) => save(s.id, { freq: e.target.value as Freq })}>
                    {FREQS.map((f) => (
                      <option key={f} value={f}>
                        {repeatLabel(f, s.first_day, f === s.freq ? s.days : null)}
                      </option>
                    ))}
                  </select>
                </label>
                {(s.freq === "weekly" || s.freq === "biweekly") && (
                  <div className="text-sm sm:col-span-2">
                    <span className="mb-1 block text-stone-500">On</span>
                    <DayPicker days={seriesDays(s.first_day, s.days)} onChange={(days) => save(s.id, { days })} />
                  </div>
                )}
                <label className="text-sm">
                  <span className="mb-1 block text-stone-500">Last meeting (optional)</span>
                  <input type="date" className="input w-full" min={s.first_day} value={s.until ?? ""} onChange={(e) => save(s.id, { until: e.target.value || null })} />
                </label>
                <SkipDays s={s} save={(p) => save(s.id, p)} />
                <button className="btn-ghost text-sm text-red-600 sm:col-span-2" onClick={() => remove(s.id)}>
                  Remove this repeating meeting
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-1 text-xs text-stone-400">From screenshots (set Repeats when you check the meetings) and events you add on the Calendar.</p>
    </div>
  );
}

/** Days left out of one series: undo a skip, or skip a coming day (a holiday). */
function SkipDays({ s, save }: { s: EventSeries; save: (p: Partial<EventSeries>) => void }) {
  const today = todayCT();
  const [err, setErr] = useState<string | null>(null);
  const skips = (s.skips ?? []).filter((d) => d >= today).sort();
  const add = (d: string) => {
    setErr(null);
    if (!d) return;
    if (!occursOn({ ...s, skips: [] }, d)) return setErr(`There's no ${s.title} that day.`);
    const moves = { ...(s.moves ?? {}) };
    delete moves[d];
    save({ skips: [...new Set([...(s.skips ?? []), d])], moves });
  };
  return (
    <div className="text-sm sm:col-span-2">
      <label className="flex flex-wrap items-center gap-2">
        <span className="text-stone-500">Skip a day</span>
        <input type="date" className="input w-auto" min={today} value="" onChange={(e) => add(e.target.value)} />
      </label>
      {err && <p className="mt-1 text-red-600">{err}</p>}
      {skips.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {skips.map((d) => (
            <button
              key={d}
              className="rounded-full bg-stone-200 px-2 py-1 text-xs dark:bg-stone-800"
              onClick={() => save({ skips: (s.skips ?? []).filter((x) => x !== d) })}
              aria-label={`Undo skip ${prettyDate(d, today)}`}
            >
              Skipped {prettyDate(d, today)} ✕
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
