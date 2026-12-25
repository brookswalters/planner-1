"use client";
import { useState } from "react";
import { prettyDateYear, todayCT } from "@/lib/time";
import { clock, mins, mondayOf, nextOnCall, nextPatch, type WorkSchedule } from "@/lib/workday";
import { useWorkSchedule } from "./useWorkSchedule";

const hhmm = (t: string | null) => (t ? t.slice(0, 5) : "");
const ORD = ["1st", "2nd", "3rd", "4th", "last"];
/** "2027-01-24" → "1/24/2027" */
const us = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}/${iso.slice(0, 4)}`;
/** "1/24/2027, 2027-03-21" → ISO dates, or null if one can't be read. */
function parseDates(text: string): string[] | null {
  const out: string[] = [];
  for (const part of text.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean)) {
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(part);
    let y: number, mo: number, d: number;
    if (m) [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(part))) [mo, d, y] = [Number(m[1]), Number(m[2]), Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3])];
    else return null;
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    out.push(`${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
  }
  return [...new Set(out)].sort();
}
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Work → Schedule: hours, lunch, on-call and patching rotations. Used by Plan my day, Today and the Calendar. */
export function ScheduleTab() {
  const w = useWorkSchedule();
  // Kept here: saving reloads the schedule and remounts the form, and "Saved." should survive that.
  const [msg, setMsg] = useState<string | null>(null);
  if (!w.loaded) return <p className="text-stone-500">Loading…</p>;
  if (!w.ready) return <p className="text-stone-600 dark:text-stone-400">Run the work schedule SQL in Supabase first, then reload.</p>;
  return <ScheduleForm key={JSON.stringify(w.s)} s={w.s} save={w.save} swaps={w.swaps} msg={msg} setMsg={setMsg} />;
}

function ScheduleForm({
  s,
  save,
  swaps,
  msg,
  setMsg,
}: {
  s: WorkSchedule;
  save: (p: Partial<WorkSchedule>) => Promise<string | null>;
  swaps: boolean;
  msg: string | null;
  setMsg: (m: string | null) => void;
}) {
  const today = todayCT();
  const [d, setD] = useState({
    work_start: hhmm(s.work_start),
    work_end: hhmm(s.work_end),
    lunch: !!s.lunch_at,
    lunch_at: hhmm(s.lunch_at) || "12:00",
    lunch_min: String(s.lunch_min),
    oncall_every_weeks: String(s.oncall_every_weeks),
    oncall_next: s.oncall_next ?? "",
    oncall_start: hhmm(s.oncall_start),
    patch_every_months: String(s.patch_every_months),
    patch_nth: String(s.patch_nth),
    patch_weekday: String(s.patch_weekday),
    patch_next: s.patch_next ?? "",
    patch_start: hhmm(s.patch_start),
    patch_end: hhmm(s.patch_end),
    patch_dates: (s.patch_dates ?? []).map(us).join(", "),
    oncall_skip: (s.oncall_skip ?? []).map(us).join(", "),
    oncall_extra: (s.oncall_extra ?? []).map(us).join(", "),
  });
  const set = (k: keyof typeof d) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setD({ ...d, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((mins(d.work_end) ?? 0) <= (mins(d.work_start) ?? 0)) return setMsg("Work ends before it starts.");
    const dates = parseDates(d.patch_dates);
    if (dates == null) return setMsg("Patching dates: write them like 1/24/2027, 3/21/2027.");
    const skip = parseDates(d.oncall_skip);
    const extra = parseDates(d.oncall_extra);
    if (skip == null || extra == null) return setMsg("Swapped weeks: write a date in each week, like 12/20/2027.");
    const err = await save({
      work_start: d.work_start,
      work_end: d.work_end,
      lunch_at: d.lunch ? d.lunch_at : null,
      lunch_min: Math.max(0, Math.min(180, Number(d.lunch_min) || 0)),
      oncall_every_weeks: Math.max(1, Math.min(52, Number(d.oncall_every_weeks) || 3)),
      oncall_next: d.oncall_next || null,
      oncall_start: d.oncall_start || "13:00",
      patch_every_months: Math.max(1, Math.min(12, Number(d.patch_every_months) || 3)),
      patch_nth: Number(d.patch_nth),
      patch_weekday: Number(d.patch_weekday),
      patch_next: d.patch_next || null,
      patch_start: d.patch_start || null,
      patch_end: d.patch_end || null,
      patch_dates: dates,
      // Any day in a swapped week counts: stored as that week's Monday.
      ...(swaps ? { oncall_skip: [...new Set(skip.map(mondayOf))], oncall_extra: [...new Set(extra.map(mondayOf))] } : {}),
    });
    setMsg(err ?? "Saved.");
  };
  const oc = nextOnCall(s, today);
  const pt = nextPatch(s, today);
  return (
    <form className="space-y-5" onSubmit={submit} aria-label="Work schedule">
      {(oc || pt) && (
        <p className="card space-y-0.5 p-3 text-sm" role="status">
          {oc && (
            <span className="block">
              📟 Next on-call: week of {prettyDateYear(oc, today)} (from {clock(mins(s.oncall_start)!)} that Monday)
            </span>
          )}
          {pt && <span className="block">🛠 Next patching: {prettyDateYear(pt, today)}</span>}
        </p>
      )}
      <fieldset className="space-y-2">
        <legend className="font-semibold">Hours</legend>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <input className="input w-auto!" type="time" value={d.work_start} onChange={set("work_start")} aria-label="Work starts" required />
          <span>to</span>
          <input className="input w-auto!" type="time" value={d.work_end} onChange={set("work_end")} aria-label="Work ends" required />
          <span className="text-stone-500">Central</span>
        </div>
        <label className="flex flex-wrap items-center gap-2 text-sm">
          <input type="checkbox" checked={d.lunch} onChange={set("lunch")} />
          <span>Hold lunch at</span>
          <input className="input w-auto!" type="time" value={d.lunch_at} onChange={set("lunch_at")} disabled={!d.lunch} aria-label="Lunch at" />
          <span>for</span>
          <input className="input w-16!" inputMode="numeric" value={d.lunch_min} onChange={set("lunch_min")} disabled={!d.lunch} aria-label="Lunch minutes" />
          <span>min</span>
        </label>
        <p className="text-xs text-stone-500">Plan my day keeps work tasks inside these hours and slides lunch if a meeting lands on it.</p>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="font-semibold">On-call</legend>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Every</span>
          <input className="input w-16!" inputMode="numeric" value={d.oncall_every_weeks} onChange={set("oncall_every_weeks")} aria-label="On-call every how many weeks" />
          <span>weeks, Monday from</span>
          <input className="input w-auto!" type="time" value={d.oncall_start} onChange={set("oncall_start")} aria-label="On-call starts Monday at" />
          <span>through Sunday night</span>
        </div>
        <label className="flex flex-wrap items-center gap-2 text-sm">
          <span>A Monday you&apos;re on</span>
          <input className="input w-auto!" type="date" value={d.oncall_next} onChange={set("oncall_next")} aria-label="A Monday you're on call" />
        </label>
        {swaps && (
          <>
            <label className="block text-sm">
              <span>Weeks you swapped away (any date in the week)</span>
              <textarea className="input mt-1" rows={1} value={d.oncall_skip} onChange={(e) => setD({ ...d, oncall_skip: e.target.value })} placeholder="12/20/2027" aria-label="On-call weeks swapped away" />
            </label>
            <label className="block text-sm">
              <span>Weeks you picked up</span>
              <textarea className="input mt-1" rows={1} value={d.oncall_extra} onChange={(e) => setD({ ...d, oncall_extra: e.target.value })} placeholder="1/11/2027" aria-label="On-call weeks picked up" />
            </label>
          </>
        )}
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="font-semibold">Patching</legend>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>The</span>
          <select className="input w-auto!" value={d.patch_nth} onChange={set("patch_nth")} aria-label="Which week">
            {ORD.map((o, i) => (
              <option key={o} value={i + 1}>
                {o}
              </option>
            ))}
          </select>
          <select className="input w-auto!" value={d.patch_weekday} onChange={set("patch_weekday")} aria-label="Which day">
            {DAYS.map((x, i) => (
              <option key={x} value={i}>
                {x}
              </option>
            ))}
          </select>
          <span>every</span>
          <input className="input w-16!" inputMode="numeric" value={d.patch_every_months} onChange={set("patch_every_months")} aria-label="Patching every how many months" />
          <span>months</span>
        </div>
        <label className="flex flex-wrap items-center gap-2 text-sm">
          <span>The next one</span>
          <input className="input w-auto!" type="date" value={d.patch_next} onChange={set("patch_next")} aria-label="Next patching day" />
        </label>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Window (optional)</span>
          <input className="input w-auto!" type="time" value={d.patch_start} onChange={set("patch_start")} aria-label="Patching starts" />
          <span>to</span>
          <input className="input w-auto!" type="time" value={d.patch_end} onChange={set("patch_end")} aria-label="Patching ends" />
        </div>

        <label className="block text-sm">
          <span>Or exact dates (these win over the rule)</span>
          <textarea className="input mt-1" rows={2} value={d.patch_dates} onChange={(e) => setD({ ...d, patch_dates: e.target.value })} placeholder="1/24/2027, 3/21/2027, …" aria-label="Exact patching dates" />
        </label>
      </fieldset>

      <div className="flex items-center gap-3">
        <button className="btn-primary">Save</button>
        {msg && <span className="text-sm text-stone-500">{msg}</span>}
      </div>
    </form>
  );
}
