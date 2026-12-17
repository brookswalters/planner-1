"use client";
import { useState } from "react";
import { useData } from "@/components/DataProvider";
import { Sheet } from "@/components/Sheet";
import { FREQS, isoDay, repeatLabel, seriesDays, type EventSeries, type Freq } from "@/lib/event-series";
import { DayPicker } from "./DayPicker";
import { supabaseBrowser } from "@/lib/supabase/client";

const hm = (t: string | null | undefined) => (t ?? "").slice(0, 5);
const plusHour = (t: string) => {
  const m = Math.min(+t.slice(0, 2) * 60 + +t.slice(3, 5) + 60, 23 * 60 + 59);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/** Add or edit one of your own events (or a whole repeating meeting). Saving puts it on the calendar right away. */
export function EventSheet({ event, day, onClose, onSaved }: { event?: EventSeries; day?: string; onClose: () => void; onSaved?: () => void }) {
  const [supabase] = useState(supabaseBrowser);
  const { today, refresh } = useData();
  const [title, setTitle] = useState(event?.title ?? "");
  const [date, setDate] = useState(event?.first_day ?? day ?? today);
  const [allDay, setAllDay] = useState(event?.all_day ?? false);
  const [start, setStart] = useState(hm(event?.start_time) || "");
  const [end, setEnd] = useState(hm(event?.end_time) || "");
  const [freq, setFreq] = useState<Freq>(event?.freq ?? "once");
  const [until, setUntil] = useState(event?.until ?? "");
  // null until you pick: then it's just the chosen day's weekday, and follows the date
  const [picked, setDays] = useState<number[] | null>(event?.days?.length ? event.days : null);
  const days = picked ?? seriesDays(date, null);
  const weekly = freq === "weekly" || freq === "biweekly";
  const [cal, setCal] = useState<"personal" | "work">(event?.calendar ?? "personal");
  const [location, setLocation] = useState(event?.location ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setErr(null);
    if (!title.trim()) return setErr("Give it a name.");
    if (!allDay && !start) return setErr("Pick a start time, or make it all day.");
    const e = allDay ? null : end && end > start ? end : plusHour(start);
    setBusy(true);
    const row = {
      title: title.trim().slice(0, 200),
      first_day: date,
      all_day: allDay,
      start_time: allDay ? null : start,
      end_time: e,
      freq,
      // one day that's just the first meeting's weekday needs no list
      days: weekly && !(days.length === 1 && days[0] === isoDay(date)) ? days : [],
      until: freq !== "once" && until ? until : null,
      calendar: cal,
      location: location.trim() || null,
    };
    const { error } = event
      ? await supabase.from("event_series").update(row).eq("id", event.id)
      : await supabase.from("event_series").insert({ ...row, source: "app" });
    setBusy(false);
    if (error) return setErr(error.message);
    await refresh();
    onSaved?.();
    onClose();
  };
  const remove = async () => {
    if (!event || !confirm(event.freq === "once" ? `Delete ${event.title}?` : `Delete every ${event.title}?`)) return;
    await supabase.from("event_series").delete().eq("id", event.id); // its calendar rows go with it
    await refresh();
    onSaved?.();
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title={event ? `Edit ${event.title}` : "New event"}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        aria-label="Event"
      >
        <input className="input w-full" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Dentist" aria-label="Event name" autoFocus={!event} />
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" className="input w-auto" value={date} onChange={(e) => setDate(e.target.value || today)} aria-label="Event day" />
          <label className="flex min-h-10 items-center gap-2 text-sm">
            <input type="checkbox" className="h-5 w-5" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} /> All day
          </label>
        </div>
        {!allDay && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="time"
              className="input tnum w-[7.75rem]"
              value={start}
              onChange={(e) => {
                setStart(e.target.value);
                if (e.target.value && (!end || end <= e.target.value)) setEnd(plusHour(e.target.value));
              }}
              aria-label="Starts"
            />
            <span className="text-stone-400">–</span>
            <input type="time" className="input tnum w-[7.75rem]" value={end} onChange={(e) => setEnd(e.target.value)} aria-label="Ends" />
          </div>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          <select className="input w-full" value={freq} onChange={(e) => setFreq(e.target.value as Freq)} aria-label="Repeats">
            {FREQS.map((f) => (
              <option key={f} value={f}>
                {repeatLabel(f, date, f === freq && weekly ? days : null)}
              </option>
            ))}
          </select>
          {freq !== "once" && <input type="date" className="input w-full" min={date} value={until} onChange={(e) => setUntil(e.target.value)} aria-label="Last one (optional)" title="Last one (optional)" />}
        </div>
        {weekly && <DayPicker days={days} onChange={setDays} />}
        <div className="grid gap-2 sm:grid-cols-2">
          <input className="input w-full" value={location} maxLength={200} onChange={(e) => setLocation(e.target.value)} placeholder="Where (optional)" aria-label="Where" />
          <select className="input w-full" value={cal} onChange={(e) => setCal(e.target.value as "personal" | "work")} aria-label="Calendar">
            <option value="personal">Personal</option>
            <option value="work">Work</option>
          </select>
        </div>
        {err && <p className="text-sm text-red-600">{err}</p>}
        <div className="flex gap-2">
          {event && (
            <button type="button" className="btn-ghost text-red-600" onClick={remove}>
              Delete
            </button>
          )}
          <button className="btn-primary flex-1" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
        <p className="text-xs text-stone-400">Shows on Today and the Calendar. The brain dump plans around it.</p>
      </form>
    </Sheet>
  );
}
