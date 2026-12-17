"use client";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { Sheet } from "@/components/Sheet";
import { EventSheet } from "./EventSheet";
import { MeetingTags } from "./MeetingTags";
import { type EventSeries, repeatLabel } from "@/lib/event-series";
import { supabaseBrowser } from "@/lib/supabase/client";
import { prettyDate } from "@/lib/time";

const hm = (t: string | null | undefined) => (t ?? "").slice(0, 5);

/** One day of a repeating meeting: skip it, or change its time for that day only. */
export function MeetingSheet({ seriesId, day, onClose }: { seriesId: string; day: string; onClose: () => void }) {
  const supabase = supabaseBrowser();
  const { today, refresh } = useData();
  const [s, setS] = useState<EventSeries | null>(null);
  const [gone, setGone] = useState(false);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    let live = true;
    supabase
      .from("event_series")
      .select("*")
      .eq("id", seriesId)
      .maybeSingle()
      .then(({ data }) => {
        if (!live) return;
        if (!data) return setGone(true);
        const x = data as EventSeries;
        setS(x);
        setStart(hm(x.moves?.[day]?.start ?? x.start_time));
        setEnd(hm(x.moves?.[day]?.end ?? x.end_time));
      });
    return () => {
      live = false;
    };
  }, [supabase, seriesId, day]);

  const write = async (p: Partial<EventSeries>) => {
    setBusy(true);
    setErr(null);
    const { error } = await supabase.from("event_series").update(p).eq("id", seriesId);
    if (!error) await supabase.rpc("event_series_fill", { p_today: today });
    setBusy(false);
    if (error) return setErr(error.message);
    await refresh();
    onClose();
  };
  const moves = { ...(s?.moves ?? {}) };
  delete moves[day];
  const skip = () => write({ skips: [...new Set([...(s?.skips ?? []), day])], moves });
  const move = () => {
    if (!start || !end || end <= start) return setErr("The end has to be after the start.");
    if (start === hm(s?.start_time) && end === hm(s?.end_time)) return write({ moves });
    return write({ moves: { ...moves, [day]: { start, end } } });
  };
  const moved = !!s?.moves?.[day];
  if (editing && s) return <EventSheet event={s} onClose={onClose} />;

  return (
    <Sheet open onClose={onClose} title={s?.title ?? "Repeating meeting"}>
      {gone ? (
        <p className="text-sm text-stone-500">This repeating meeting was removed.</p>
      ) : !s ? (
        <p className="text-sm text-stone-500">Loading…</p>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-stone-500">
            {s.freq === "once" ? prettyDate(day, today) : `↻ ${repeatLabel(s.freq, s.first_day, s.days)} · this one is ${prettyDate(day, today).toLowerCase().startsWith("today") ? "today" : prettyDate(day, today)}`}
            {!s.all_day ? ` · ${hm(s.moves?.[day]?.start ?? s.start_time)}–${hm(s.moves?.[day]?.end ?? s.end_time)}` : " · all day"}
            {moved ? " (moved)" : ""}
            {s.location ? ` · 📍 ${s.location}` : ""}
          </p>
          {s.freq !== "once" && (
            <>
          <button className="btn-outline w-full" disabled={busy} onClick={skip}>
            Skip this one
          </button>
          {!s.all_day && (
            <div className="rounded-xl bg-stone-50 p-3 dark:bg-stone-950">
              <div className="mb-2 text-sm font-medium">Different time, just this day</div>
              <div className="flex flex-wrap items-center gap-2">
                <input type="time" className="input tnum w-[7.75rem]" value={start} onChange={(e) => setStart(e.target.value)} aria-label="Start this day" />
                <span className="text-stone-400">–</span>
                <input type="time" className="input tnum w-[7.75rem]" value={end} onChange={(e) => setEnd(e.target.value)} aria-label="End this day" />
                <button className="btn-primary min-h-10 px-3" disabled={busy} onClick={move}>
                  Save
                </button>
              </div>
              {moved && (
                <button className="btn-ghost mt-2 text-sm" disabled={busy} onClick={() => write({ moves })}>
                  Back to the usual {hm(s.start_time)}
                </button>
              )}
            </div>
          )}
            </>
          )}
          <MeetingTags title={s.title ?? ""} day={day} />
          {err && <p className="text-sm text-red-600">{err}</p>}
          <button className="btn-ghost w-full text-sm" onClick={() => setEditing(true)}>
            {s.freq === "once" ? "Edit or delete" : "Edit every one"}
          </button>
        </div>
      )}
    </Sheet>
  );
}
