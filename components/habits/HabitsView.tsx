"use client";
import { useState } from "react";
import { Sheet } from "@/components/Sheet";
import { monthGrid, monthTitle, addMonthsYM, ym } from "@/lib/calendar";
import { WEEKDAY_SHORT, bestStreak, countOn, daysLabel, hitRate, streak, type Habit, type Routine, type RoutineStep } from "@/lib/habits";
import { addDays, formatClock } from "@/lib/time";
import { useHabits } from "./useHabits";

type Tab = "habits" | "routines";
const ALL = [0, 1, 2, 3, 4, 5, 6];
const STARTERS: { name: string; emoji: string; target?: number }[] = [
  { name: "Water", emoji: "💧", target: 8 },
  { name: "Read 10 min", emoji: "📖" },
  { name: "Stretch", emoji: "🧘" },
  { name: "Vitamins", emoji: "💊" },
  { name: "Walk", emoji: "🚶" },
  { name: "No phone in bed", emoji: "📵" },
];
const ROUTINE_STARTERS: { name: string; at: string; steps: string[] }[] = [
  { name: "Morning routine", at: "07:00", steps: ["Make the bed", "Glass of water", "Meds & vitamins", "Look at Today"] },
  { name: "Bedtime routine", at: "22:00", steps: ["Phone on the charger", "Lay out tomorrow's clothes", "Brush teeth", "Read"] },
];
const hhmm = (t: string) => formatClock(Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)));

function DayPicker({ days, onChange }: { days: number[]; onChange: (d: number[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label="Days">
      {WEEKDAY_SHORT.map((w, i) => {
        const on = days.includes(i);
        return (
          <button
            type="button"
            key={w}
            aria-pressed={on}
            onClick={() => {
              const next = on ? days.filter((d) => d !== i) : [...days, i].sort();
              if (next.length) onChange(next);
            }}
            className={`min-h-10 min-w-11 rounded-lg border px-2 text-sm ${on ? "border-stone-900 bg-stone-900 text-white dark:border-white dark:bg-white dark:text-stone-900" : "border-stone-300 text-stone-600 dark:border-stone-700 dark:text-stone-300"}`}
          >
            {w}
          </button>
        );
      })}
    </div>
  );
}

/** Habits & routines: streaks, a month of check-offs, and the routines that show on Today at their time. */
export function HabitsView() {
  const hb = useHabits();
  const [tab, setTab] = useState<Tab>("habits");
  const [edit, setEdit] = useState<Habit | "new" | null>(null);
  const [editR, setEditR] = useState<Routine | "new" | null>(null);
  const [month, setMonth] = useState(() => ym(hb.today));
  const [err, setErr] = useState<string | null>(null);

  if (hb.loaded && !hb.ready)
    return (
      <div className="mx-auto max-w-3xl">
        <h1 className="mb-2 text-2xl font-bold tracking-tight md:text-3xl">Habits &amp; routines</h1>
        <p className="card p-4 text-stone-600 dark:text-stone-300">
          One step first: run <code>supabase/migrations/20270116000000_habits_routines_docs.sql</code> in Supabase.
        </p>
      </div>
    );

  const addStarter = async (s: (typeof STARTERS)[number]) => {
    const { error } = await hb.supabase.from("habits").insert({ user_id: hb.userId, name: s.name, emoji: s.emoji, target: s.target ?? 1, sort: hb.habits.length });
    setErr(error?.message ?? null);
    await hb.load();
  };
  const addRoutineStarter = async (s: (typeof ROUTINE_STARTERS)[number]) => {
    const { data, error } = await hb.supabase.from("routines").insert({ user_id: hb.userId, name: s.name, at: s.at, sort: hb.routines.length }).select().single();
    if (error) return setErr(error.message);
    await hb.supabase.from("routine_steps").insert(s.steps.map((text, i) => ({ routine_id: data.id, user_id: hb.userId, text, sort: i })));
    await hb.load();
  };
  const grid = monthGrid(month);
  const unused = STARTERS.filter((s) => !hb.habits.some((h) => h.name.toLowerCase() === s.name.toLowerCase()));

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-bold tracking-tight md:text-3xl">Habits &amp; routines</h1>
        <button className="btn-primary" onClick={() => (tab === "habits" ? setEdit("new") : setEditR("new"))}>
          {tab === "habits" ? "+ Habit" : "+ Routine"}
        </button>
      </header>
      <div className="flex gap-1" role="tablist" aria-label="Habits or routines">
        {(["habits", "routines"] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`btn px-4 ${tab === t ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "text-stone-600 dark:text-stone-400"}`}
          >
            {t === "habits" ? "Habits" : "Routines"}
          </button>
        ))}
      </div>
      {err && <p className="text-sm text-red-600">{err}</p>}

      {tab === "habits" && (
        <>
          {hb.loaded && hb.habits.length === 0 && <p className="text-stone-500">Small things you want to do most days. Tap one to start, or add your own.</p>}
          {unused.length > 0 && hb.loaded && (
            <div className="flex flex-wrap gap-2" aria-label="Quick add a habit" role="group">
              {unused.map((s) => (
                <button key={s.name} className="btn-outline min-h-10 px-3 text-sm" onClick={() => addStarter(s)}>
                  + {s.emoji} {s.name}
                </button>
              ))}
            </div>
          )}
          {hb.habits.length > 0 && (
            <div className="flex items-center gap-1">
              <h2 className="mr-auto font-semibold">{monthTitle(month)}</h2>
              <button className="btn-ghost w-11 px-0 text-xl" aria-label="Previous month" onClick={() => setMonth(addMonthsYM(month, -1))}>
                ‹
              </button>
              <button className="btn-ghost w-11 px-0 text-xl" aria-label="Next month" disabled={month >= ym(hb.today)} onClick={() => setMonth(addMonthsYM(month, 1))}>
                ›
              </button>
            </div>
          )}
          {hb.habits.map((h) => {
            const st = streak(h, hb.checks, hb.today);
            const best = bestStreak(h, hb.checks, addDays(hb.today, -365), hb.today);
            const rate = hitRate(h, hb.checks, addDays(hb.today, -29), hb.today);
            return (
              <section key={h.id} className={`card p-4 ${h.active ? "" : "opacity-60"}`} aria-label={h.name}>
                <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h3 className="text-lg font-semibold">
                    {h.emoji && <span aria-hidden>{h.emoji} </span>}
                    {h.name}
                  </h3>
                  <span className="text-sm text-stone-500">
                    {daysLabel(h.days)}
                    {h.target > 1 ? ` · ${h.target} a day` : ""}
                    {h.active ? "" : " · paused"}
                  </span>
                  <button className="btn-ghost ml-auto min-h-10 px-3 text-sm" onClick={() => setEdit(h)} aria-label={`Edit ${h.name}`}>
                    Edit
                  </button>
                </div>
                <dl className="mb-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-stone-50 p-2 dark:bg-stone-900">
                    <dt className="text-xs text-stone-500">Streak</dt>
                    <dd className="tnum text-xl font-semibold">{st}</dd>
                  </div>
                  <div className="rounded-lg bg-stone-50 p-2 dark:bg-stone-900">
                    <dt className="text-xs text-stone-500">Best</dt>
                    <dd className="tnum text-xl font-semibold">{best}</dd>
                  </div>
                  <div className="rounded-lg bg-stone-50 p-2 dark:bg-stone-900">
                    <dt className="text-xs text-stone-500">Last 30 days</dt>
                    <dd className="tnum text-xl font-semibold">{rate.due ? `${Math.round((rate.hit / rate.due) * 100)}%` : "–"}</dd>
                  </div>
                </dl>
                <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-stone-400" aria-hidden>
                  {WEEKDAY_SHORT.map((w) => (
                    <span key={w}>{w[0]}</span>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1" role="group" aria-label={`${h.name}, ${monthTitle(month)}`}>
                  {grid.map((d) => {
                    const inMonth = ym(d) === month;
                    const n = countOn(hb.checks, h.id, d);
                    const ok = n >= h.target;
                    const part = n > 0 && !ok;
                    const due = h.days.includes((new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7);
                    const future = d > hb.today;
                    if (!inMonth) return <span key={d} />;
                    return (
                      <button
                        key={d}
                        disabled={future}
                        aria-pressed={ok}
                        aria-label={`${d.slice(5)}: ${ok ? "done" : part ? `${n} of ${h.target}` : due ? "not done" : "day off"}`}
                        onClick={() => hb.setCount(h.id, d, ok ? 0 : h.target)}
                        className={`tnum flex aspect-square min-h-9 items-center justify-center rounded-md text-xs ${
                          ok ? "bg-green-700 font-semibold text-white" : part ? "bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-200" : due ? "bg-stone-100 text-stone-500 dark:bg-stone-800" : "text-stone-300 dark:text-stone-600"
                        } ${d === hb.today ? "ring-2 ring-stone-900 dark:ring-white" : ""} disabled:opacity-40`}
                      >
                        {Number(d.slice(8))}
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
          {hb.habits.length > 0 && <p className="text-xs text-stone-500">Tap a past day to fill it in or clear it. Days off the schedule don&rsquo;t break a streak.</p>}
        </>
      )}

      {tab === "routines" && (
        <>
          <p className="text-stone-500">A checklist for a time of day. It shows on Today from an hour before until it&rsquo;s done, and starts fresh each day.</p>
          {hb.loaded && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Quick add a routine">
              {ROUTINE_STARTERS.filter((s) => !hb.routines.some((r) => r.name === s.name)).map((s) => (
                <button key={s.name} className="btn-outline min-h-10 px-3 text-sm" onClick={() => addRoutineStarter(s)}>
                  + {s.name}
                </button>
              ))}
            </div>
          )}
          {hb.routines.map((r) => (
            <RoutineCard key={r.id} r={r} steps={hb.steps.filter((s) => s.routine_id === r.id)} hb={hb} onEdit={() => setEditR(r)} />
          ))}
        </>
      )}

      {edit && <HabitSheet habit={edit === "new" ? null : edit} hb={hb} onClose={() => setEdit(null)} />}
      {editR && <RoutineSheet routine={editR === "new" ? null : editR} hb={hb} onClose={() => setEditR(null)} />}
    </div>
  );
}

type HB = ReturnType<typeof useHabits>;

function RoutineCard({ r, steps, hb, onEdit }: { r: Routine; steps: RoutineStep[]; hb: HB; onEdit: () => void }) {
  const [text, setText] = useState("");
  const add = async () => {
    if (!text.trim()) return;
    await hb.supabase.from("routine_steps").insert({ routine_id: r.id, user_id: hb.userId, text: text.trim().slice(0, 120), sort: steps.length });
    setText("");
    await hb.load();
  };
  const move = async (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= steps.length) return;
    await Promise.all([
      hb.supabase.from("routine_steps").update({ sort: j }).eq("id", steps[i].id),
      hb.supabase.from("routine_steps").update({ sort: i }).eq("id", steps[j].id),
    ]);
    await hb.load();
  };
  const remove = async (id: string) => {
    await hb.supabase.from("routine_steps").delete().eq("id", id);
    await hb.load();
  };
  const total = steps.reduce((s, x) => s + (x.minutes ?? 0), 0);
  return (
    <section className={`card p-4 ${r.active ? "" : "opacity-60"}`} aria-label={r.name}>
      <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-lg font-semibold">{r.name}</h3>
        <span className="text-sm text-stone-500">
          {hhmm(r.at)} · {daysLabel(r.days)}
          {total ? ` · about ${total} min` : ""}
          {r.active ? "" : " · paused"}
        </span>
        <button className="btn-ghost ml-auto min-h-10 px-3 text-sm" onClick={onEdit} aria-label={`Edit ${r.name}`}>
          Edit
        </button>
      </div>
      <ol className="divide-y divide-stone-100 dark:divide-stone-800">
        {steps.map((s, i) => (
          <li key={s.id} className="flex min-h-11 items-center gap-1">
            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
              <input type="checkbox" className="size-5 shrink-0" checked={hb.done.has(s.id)} onChange={() => hb.toggleStep(s.id)} aria-label={`Done today: ${s.text}`} />
              <span className={`min-w-0 flex-1 truncate ${hb.done.has(s.id) ? "text-stone-400 line-through" : ""}`}>{s.text}</span>
            </label>
            <button className="btn-ghost min-h-10 w-10 px-0" aria-label={`Move ${s.text} up`} disabled={i === 0} onClick={() => move(i, -1)}>
              ↑
            </button>
            <button className="btn-ghost min-h-10 w-10 px-0" aria-label={`Move ${s.text} down`} disabled={i === steps.length - 1} onClick={() => move(i, 1)}>
              ↓
            </button>
            <button className="btn-ghost min-h-10 w-10 px-0 text-stone-400" aria-label={`Remove ${s.text}`} onClick={() => remove(s.id)}>
              ✕
            </button>
          </li>
        ))}
      </ol>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input className="input min-w-0 flex-1" value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a step" aria-label={`New step for ${r.name}`} maxLength={120} />
        <button className="btn-outline">Add</button>
      </form>
    </section>
  );
}

function HabitSheet({ habit, hb, onClose }: { habit: Habit | null; hb: HB; onClose: () => void }) {
  const [name, setName] = useState(habit?.name ?? "");
  const [emoji, setEmoji] = useState(habit?.emoji ?? "");
  const [days, setDays] = useState<number[]>(habit?.days ?? ALL);
  const [target, setTarget] = useState(habit?.target ?? 1);
  const [active, setActive] = useState(habit?.active ?? true);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    if (!name.trim()) return setErr("Give it a name.");
    const row = { name: name.trim().slice(0, 60), emoji: emoji.trim().slice(0, 8) || null, days, target: Math.min(Math.max(1, target), 50), active };
    const { error } = habit
      ? await hb.supabase.from("habits").update(row).eq("id", habit.id)
      : await hb.supabase.from("habits").insert({ ...row, user_id: hb.userId, sort: hb.habits.length });
    if (error) return setErr(error.message);
    await hb.load();
    onClose();
  };
  const remove = async () => {
    if (!habit || !confirm(`Delete ${habit.name} and its history?`)) return;
    await hb.supabase.from("habits").delete().eq("id", habit.id);
    await hb.load();
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={habit ? `Edit ${habit.name}` : "New habit"}>
      <form
        className="space-y-3"
        aria-label="Habit"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="flex gap-2">
          <input className="input w-16 text-center" value={emoji} onChange={(e) => setEmoji(e.target.value)} placeholder="🙂" aria-label="Emoji" maxLength={8} />
          <input className="input min-w-0 flex-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="Read 10 min" aria-label="Habit name" maxLength={60} autoFocus={!habit} />
        </div>
        <DayPicker days={days} onChange={setDays} />
        <label className="flex items-center gap-2 text-sm">
          Times a day
          <input type="number" min={1} max={50} className="input w-20" value={target} onChange={(e) => setTarget(Number(e.target.value) || 1)} />
          <span className="text-stone-500">(8 for glasses of water)</span>
        </label>
        {habit && (
          <label className="flex min-h-10 items-center gap-2 text-sm">
            <input type="checkbox" className="size-5" checked={!active} onChange={(e) => setActive(!e.target.checked)} /> Paused (hidden from Today)
          </label>
        )}
        {err && <p className="text-sm text-red-600">{err}</p>}
        <div className="flex gap-2">
          {habit && (
            <button type="button" className="btn-ghost text-red-600" onClick={remove}>
              Delete
            </button>
          )}
          <button className="btn-primary flex-1">Save</button>
        </div>
      </form>
    </Sheet>
  );
}

function RoutineSheet({ routine, hb, onClose }: { routine: Routine | null; hb: HB; onClose: () => void }) {
  const [name, setName] = useState(routine?.name ?? "");
  const [at, setAt] = useState(routine?.at ?? "07:00");
  const [days, setDays] = useState<number[]>(routine?.days ?? ALL);
  const [active, setActive] = useState(routine?.active ?? true);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    if (!name.trim()) return setErr("Give it a name.");
    const row = { name: name.trim().slice(0, 60), at, days, active };
    const { error } = routine
      ? await hb.supabase.from("routines").update(row).eq("id", routine.id)
      : await hb.supabase.from("routines").insert({ ...row, user_id: hb.userId, sort: hb.routines.length });
    if (error) return setErr(error.message);
    await hb.load();
    onClose();
  };
  const remove = async () => {
    if (!routine || !confirm(`Delete ${routine.name}?`)) return;
    await hb.supabase.from("routines").delete().eq("id", routine.id);
    await hb.load();
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={routine ? `Edit ${routine.name}` : "New routine"}>
      <form
        className="space-y-3"
        aria-label="Routine"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <input className="input w-full" value={name} onChange={(e) => setName(e.target.value)} placeholder="Morning routine" aria-label="Routine name" maxLength={60} autoFocus={!routine} />
        <label className="flex items-center gap-2 text-sm">
          Starts at
          <input type="time" className="input tnum w-[7.75rem]" value={at} onChange={(e) => e.target.value && setAt(e.target.value)} aria-label="Starts at" />
        </label>
        <DayPicker days={days} onChange={setDays} />
        {routine && (
          <label className="flex min-h-10 items-center gap-2 text-sm">
            <input type="checkbox" className="size-5" checked={!active} onChange={(e) => setActive(!e.target.checked)} /> Paused (hidden from Today)
          </label>
        )}
        {!routine && <p className="text-xs text-stone-500">Add its steps after saving.</p>}
        {err && <p className="text-sm text-red-600">{err}</p>}
        <div className="flex gap-2">
          {routine && (
            <button type="button" className="btn-ghost text-red-600" onClick={remove}>
              Delete
            </button>
          )}
          <button className="btn-primary flex-1">Save</button>
        </div>
      </form>
    </Sheet>
  );
}
