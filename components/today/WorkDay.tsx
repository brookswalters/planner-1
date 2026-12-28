"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ScreenshotImportButton } from "@/components/calendar/ScreenshotImport";
import { useData } from "@/components/DataProvider";
import { Sheet } from "@/components/Sheet";
import { useWorkSchedule } from "@/components/work/useWorkSchedule";
import { ctDateOf, ctMinutesOf, ctToISO, daysBetween, prettyDateYear, todayCT, weekdayIndex } from "@/lib/time";
import { clock, mins, nextOnCall, onCallDay, patchDays, planDay, type Span } from "@/lib/workday";
import { useNowMinutes } from "./Timeline";

/** Today: on-call and patching notices, and Plan my day (fits today's tasks into the open time between meetings). */
export function WorkDay() {
  const { tasks, events, today, updateTask } = useData();
  const w = useWorkSchedule();
  const now = useNowMinutes();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const s = w.s;
  const oc = onCallDay(s, today);
  const patchToday = patchDays(s, today, today).length > 0;
  const nextOc = nextOnCall(s, today);
  const ocSoon = !oc && nextOc ? daysBetween(today, nextOc) : null;
  const weekday = weekdayIndex(today) < 5;
  const spans: Span[] = useMemo(
    () =>
      events
        .filter((e) => !e.all_day && e.start_at && e.end_at)
        .map((e) => ({
          start: ctDateOf(e.start_at!) === today ? ctMinutesOf(e.start_at!) : 0,
          end: ctDateOf(e.end_at!) === today ? ctMinutesOf(e.end_at!) : 24 * 60,
        }))
        .concat(tasks.filter((t) => t.start_at && t.status !== "done" && t.status !== "dropped").map((t) => ({ start: ctMinutesOf(t.start_at!), end: ctMinutesOf(t.start_at!) + Math.max(15, t.duration_min ?? 30) }))),
    [events, tasks, today],
  );
  const isToday = today === todayCT();
  // A workday with nothing on the calendar: likely the meetings just aren't in yet.
  const noMeetings = weekday && !patchToday && !events.some((e) => !e.all_day && e.start_at);
  const plan = useMemo(
    () => planDay(tasks, spans, s, { now: isToday ? now : null, light: !!oc || patchToday, workday: weekday && !patchToday }),
    [tasks, spans, s, now, isToday, oc, patchToday, weekday],
  );
  const unscheduled = tasks.filter((t) => !t.start_at && t.status !== "done" && t.status !== "dropped").length;
  if (!w.loaded || !w.ready) return null;

  const apply = async () => {
    setBusy(true);
    for (const p of plan.placed) await updateTask(p.task.id, { start_at: ctToISO(today, p.start), duration_min: p.end - p.start });
    setBusy(false);
    setOpen(false);
  };

  const notes: string[] = [];
  if (oc === "starts") notes.push(`📟 On call from ${clock(mins(s.oncall_start)!)} today through Sunday night`);
  else if (oc === "ends") notes.push("📟 Last day on call (through tonight)");
  else if (oc) notes.push("📟 On call this week");
  else if (ocSoon != null && ocSoon <= 3) notes.push(`📟 On call starts ${ocSoon === 0 ? "today" : ocSoon === 1 ? "tomorrow" : prettyDateYear(nextOc!, today)}`);
  if (patchToday) notes.push(`🛠 Patching today${s.patch_start ? `, ${clock(mins(s.patch_start)!)}${s.patch_end ? `–${clock(mins(s.patch_end)!)}` : ""}` : ""}`);
  const patchTomorrow = !patchToday && patchDays(s, nextDay(today), nextDay(today)).length > 0;
  if (patchTomorrow) notes.push("🛠 Patching tomorrow");

  if (!notes.length && !unscheduled) return null;

  return (
    <section className="card flex flex-wrap items-center gap-x-3 gap-y-2 p-3" aria-label="Work day">
      <div className="min-w-0 flex-1 text-sm">
        {notes.map((n) => (
          <span key={n} className="block font-medium">
            {n}
          </span>
        ))}
        <span className="block text-stone-500">
          {unscheduled ? `${unscheduled} task${unscheduled === 1 ? "" : "s"} without a time` : "Everything has a time"} ·{" "}
          {weekday && !patchToday ? `work ${clock(mins(s.work_start)!)}–${clock(mins(s.work_end)!)}` : "day off"}
        </span>
      </div>
      <button className="btn-outline shrink-0" onClick={() => setOpen(true)} disabled={!unscheduled}>
        Plan my day
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Plan my day">
        <div className="space-y-3">
          <p className="text-sm text-stone-500">
            {weekday && !patchToday ? "Work tasks go between meetings in work hours, the rest after work. " : "A day off: everything goes in the open time. "}
            {plan.light ? "It's an on-call or patching day, so it leaves about a third of the open time free. " : ""}
            Higher priority and sooner deadlines first.
          </p>
          {noMeetings && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sky-50 p-3 text-sm dark:bg-sky-950/40" aria-label="No meetings yet">
              <span>No meetings on today&apos;s calendar. Add them first so the plan works around them.</span>
              <ScreenshotImportButton className="btn-outline min-h-9 px-3 text-sm" label="📷 Add today's meetings" />
            </div>
          )}
          {plan.lunch && <p className="text-sm">🥪 Lunch held {clock(plan.lunch.start)}–{clock(plan.lunch.end)}</p>}
          {plan.placed.length > 0 ? (
            <ol className="divide-y divide-stone-100 dark:divide-stone-800" aria-label="Planned">
              {plan.placed.map((p) => (
                <li key={p.task.id} className="flex items-baseline gap-3 py-2">
                  <span className="tnum w-20 shrink-0 text-sm text-stone-500">{clock(p.start)}</span>
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{p.task.title}</span>
                  <span className="tnum shrink-0 text-xs text-stone-500">{p.end - p.start} min</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm">No open time left today for these.</p>
          )}
          {plan.left.length > 0 && (
            <p className="text-sm text-amber-700 dark:text-amber-400">
              Won&apos;t fit today: {plan.left.map((t) => t.title).join(", ")}. Move them to another day or shorten them.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn-primary" onClick={() => void apply()} disabled={busy || !plan.placed.length}>
              {busy ? "Planning…" : `Put ${plan.placed.length} on the timeline`}
            </button>
            <Link href="/work?tab=schedule" className="text-sm text-stone-500 underline">
              Hours and rotations
            </Link>
          </div>
        </div>
      </Sheet>
    </section>
  );
}

const nextDay = (d: string) => {
  const x = new Date(d + "T12:00:00Z");
  x.setUTCDate(x.getUTCDate() + 1);
  return x.toISOString().slice(0, 10);
};
