"use client";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import {
  WEEKDAYS,
  WORKOUT_KINDS,
  daysLabel,
  goalStreak,
  recoveryIn,
  lastTime,
  newBests,
  personalBests,
  progressLine,
  setsSummary,
  weekCounts,
  weekdayOf,
  workoutKindOf,
  type GymSet,
  type Routine,
  type Workout,
  type WorkoutKind,
} from "@/lib/gym";
import { formatClock, prettyDate } from "@/lib/time";
import { AppleFitnessCard } from "./AppleFitnessCard";
import { GymShotImport } from "./GymShotImport";
import { useGym, type GymApi } from "./useGym";

type Tab = "log" | "routines" | "progress";
type OnError = (e: string | null) => void;
const H2 = ({ children }: { children: ReactNode }) => <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{children}</h2>;
const clock = (hhmm: string | null) => (hhmm ? formatClock(+hhmm.slice(0, 2) * 60 + +hhmm.slice(3, 5)) : "");
const numOrNull = (s: string) => (s.trim() === "" || Number.isNaN(Number(s)) ? null : Number(s));
const money = (n: number) => `$${n.toFixed(n % 1 ? 2 : 0)}`;
const FEELS = ["😫", "😕", "🙂", "😀", "🔥"];

export function GymView() {
  const g = useGym();
  const [tab, setTab] = useState<Tab>("log");
  const [err, setErr] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  if (!g.loaded) return <p className="text-stone-500">Loading…</p>;
  if (!g.ready)
    return (
      <div className="mx-auto max-w-xl space-y-3">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Gym</h1>
        <p className="card p-4 text-stone-600 dark:text-stone-400">
          Gym needs one database update: run <code>supabase/migrations/20270106000000_gym.sql</code> in the Supabase SQL editor, then reload.
        </p>
      </div>
    );

  const { thisWeek, history } = weekCounts(g.workouts, g.today);
  const streak = goalStreak(history, g.goal);
  const rec = recoveryIn(g.workouts, history[history.length - 1].start, g.today);

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <header>
        <div className="flex items-baseline justify-between gap-2">
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Gym</h1>
          <Link href="/health" className="-my-3 inline-block py-3 text-sm text-stone-500 underline-offset-2 hover:underline">
            Health →
          </Link>
        </div>
        <p className="text-sm text-stone-500">
          <span className="tnum">
            {thisWeek} of {g.goal}
          </span>{" "}
          this week{streak > 1 ? ` · ${streak}-week streak` : ""}
          {rec.sessions ? ` · 🧖 ${rec.sessions} recovery` : ""}
        </p>
        <p className="mt-1 text-xs text-stone-400">Private to you. Claude only sees a screenshot you choose to import.</p>
      </header>

      <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Gym sections">
        {(
          [
            ["log", "Log"],
            ["routines", "Routines"],
            ["progress", "Progress"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`btn shrink-0 px-4 ${tab === id ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "text-stone-600 dark:text-stone-400"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {err && (
        <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {err}
        </p>
      )}

      {tab === "log" && <LogTab g={g} onError={setErr} openId={openId} setOpenId={setOpenId} />}
      {tab === "routines" && <RoutinesTab g={g} onError={setErr} />}
      {tab === "progress" && <ProgressTab g={g} onError={setErr} thisWeek={thisWeek} history={history} streak={streak} />}
    </div>
  );
}

// ---- Log ---------------------------------------------------------------------------------------

function LogTab({ g, onError, openId, setOpenId }: { g: GymApi; onError: OnError; openId: string | null; setOpenId: (id: string | null) => void }) {
  const [shown, setShown] = useState(10);
  const [busy, setBusy] = useState(false);
  const open = openId ? g.workoutMap.get(openId) : undefined;
  const wd = weekdayOf(g.today);
  const active = g.routines.filter((r) => r.active);
  const todays = active.filter((r) => r.weekdays.includes(wd));
  const others = active.filter((r) => !r.weekdays.includes(wd));
  const doneToday = new Set(g.workouts.filter((w) => w.day === g.today && w.routine_id).map((w) => w.routine_id));

  const start = async (kind: WorkoutKind, routine?: Routine) => {
    if (busy) return;
    setBusy(true);
    const title = routine?.name ?? workoutKindOf(kind).label;
    const { data, error } = await g.supabase
      .from("gym_workouts")
      .insert({ user_id: g.userId, day: g.today, kind, title, routine_id: routine?.id ?? null })
      .select("id")
      .single();
    onError(error?.message ?? null);
    if (data) {
      // Today's "Gym: …" task is done now; the trigger sees this workout and won't log another.
      if (routine)
        await g.supabase
          .from("tasks")
          .update({ status: "done", completed_at: new Date().toISOString() })
          .eq("gym_routine_id", routine.id)
          .eq("plan_date", g.today)
          .in("status", ["todo", "doing"]);
      await g.sync();
      setOpenId(data.id);
    }
    setBusy(false);
  };

  if (open) return <WorkoutEditor g={g} w={open} onError={onError} onClose={() => setOpenId(null)} />;

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="card min-w-0 space-y-3 p-4" aria-label="Start a workout">
        <H2>Start a workout</H2>
        {todays.length > 0 && (
          <div className="space-y-2">
            {todays.map((r) => (
              <button
                key={r.id}
                disabled={busy}
                onClick={() => start("lift", r)}
                className="btn-primary flex min-h-12 w-full items-center justify-between px-4"
              >
                <span className="truncate">
                  {doneToday.has(r.id) ? "✓ " : "▶ "}
                  {r.name}
                </span>
                <span className="shrink-0 text-sm opacity-80">{r.start_time ? clock(r.start_time) : "Today"}</span>
              </button>
            ))}
          </div>
        )}
        {others.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {others.map((r) => (
              <button key={r.id} disabled={busy} onClick={() => start("lift", r)} className="btn-outline min-h-11 px-3 text-sm">
                {r.name}
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-2" role="group" aria-label="Blank workout">
          {WORKOUT_KINDS.filter((k) => !k.recovery).map((k) => (
            <button key={k.id} disabled={busy} onClick={() => start(k.id)} className="btn-outline min-h-11 px-3 text-sm">
              <span aria-hidden>{k.emoji}</span> {k.label}
            </button>
          ))}
        </div>
        <h3 className="pt-1 text-sm font-semibold text-stone-500">Recovery</h3>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Recovery">
          {WORKOUT_KINDS.filter((k) => k.recovery).map((k) => (
            <button key={k.id} disabled={busy} onClick={() => start(k.id)} className="btn-outline min-h-11 px-3 text-sm">
              <span aria-hidden>{k.emoji}</span> {k.label}
            </button>
          ))}
        </div>
        {active.length === 0 && <p className="text-sm text-stone-500">Tip: make a routine (like “Push day” on Mon and Thu) and it shows up on Today on those days.</p>}
      </section>

      <section className="card min-w-0 space-y-2 p-4" aria-label="Recent workouts">
        <H2>Recent</H2>
        {g.workouts.length === 0 && <p className="py-2 text-sm text-stone-500">Nothing logged yet.</p>}
        <ul className="divide-y divide-stone-100 dark:divide-stone-800">
          {g.workouts.slice(0, shown).map((w) => (
            <li key={w.id}>
              <button className="flex w-full items-start gap-3 py-3 text-left" onClick={() => setOpenId(w.id)}>
                <span className="text-xl" aria-hidden>
                  {workoutKindOf(w.kind).emoji}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    {w.title}
                    {w.ext_id?.startsWith("apple:") ? (
                      <span className="ml-1 text-xs font-normal text-stone-400" title="From Apple Fitness">
                        ⌚
                      </span>
                    ) : w.source === "screenshot" ? (
                      <span className="ml-1 text-xs font-normal text-stone-400" title="From a screenshot">
                        📷
                      </span>
                    ) : null}
                  </span>
                  <span className="block truncate text-sm text-stone-500">
                    {prettyDate(w.day, g.today)}
                    {workoutLine(w, g.sets) ? ` · ${workoutLine(w, g.sets)}` : ""}
                  </span>
                </span>
                {w.feel ? (
                  <span aria-label={`Felt ${w.feel} of 5`} className="shrink-0">
                    {FEELS[w.feel - 1]}
                  </span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
        {g.workouts.length > shown && (
          <button className="btn-ghost text-sm" onClick={() => setShown(shown + 20)}>
            Show more ({g.workouts.length - shown})
          </button>
        )}
      </section>
      <GymShotImport g={g} onError={onError} />
      <AppleFitnessCard g={g} />
    </div>
  );
}

function workoutLine(w: Workout, sets: GymSet[]): string {
  const parts: string[] = [];
  if (w.minutes) parts.push(`${w.minutes} min`);
  if (w.distance_mi) parts.push(`${w.distance_mi} mi`);
  if (w.calories) parts.push(`${w.calories} cal`);
  const mine = sets.filter((s) => s.workout_id === w.id);
  if (mine.length) {
    const ex = new Set(mine.map((s) => s.exercise_id)).size;
    parts.push(`${ex} exercise${ex === 1 ? "" : "s"}, ${mine.length} set${mine.length === 1 ? "" : "s"}`);
  }
  return parts.join(" · ");
}

function WorkoutEditor({ g, w, onError, onClose }: { g: GymApi; w: Workout; onError: OnError; onClose: () => void }) {
  const routine = w.routine_id ? g.routines.find((r) => r.id === w.routine_id) : undefined;
  const mine = useMemo(() => g.sets.filter((s) => s.workout_id === w.id).sort((a, b) => a.sort - b.sort), [g.sets, w.id]);
  const [added, setAdded] = useState<string[]>([]);
  const [newEx, setNewEx] = useState("");
  const bests = useMemo(() => newBests(w.id, g.sets, g.workoutMap), [w.id, g.sets, g.workoutMap]);
  const kind = workoutKindOf(w.kind);

  // The exercises on screen: the routine's, then any with sets, then ones just added.
  const exIds = useMemo(() => {
    const ids: string[] = [];
    for (const id of [...(routine?.exercise_ids ?? []), ...mine.map((s) => s.exercise_id), ...added]) if (!ids.includes(id) && g.exerciseMap.has(id)) ids.push(id);
    return ids;
  }, [routine, mine, added, g.exerciseMap]);

  const patch = async (fields: Partial<Workout>) => {
    g.setData((d) => ({ ...d, workouts: d.workouts.map((x) => (x.id === w.id ? { ...x, ...fields } : x)) }));
    const { error } = await g.supabase.from("gym_workouts").update(fields).eq("id", w.id);
    onError(error?.message ?? null);
    if (error) g.reload();
  };

  const addSet = async (exerciseId: string) => {
    const here = mine.filter((s) => s.exercise_id === exerciseId);
    const prev = here[here.length - 1] ?? lastTime(exerciseId, g.sets, g.workoutMap, w.id)?.sets[0];
    const sort = mine.length ? Math.max(...mine.map((s) => s.sort)) + 1 : 0;
    const { data, error } = await g.supabase
      .from("gym_sets")
      .insert({ user_id: g.userId, workout_id: w.id, exercise_id: exerciseId, sort, reps: prev?.reps ?? null, weight_lbs: prev?.weight_lbs ?? null })
      .select("id, workout_id, exercise_id, sort, reps, weight_lbs")
      .single();
    onError(error?.message ?? null);
    if (data) g.setData((d) => ({ ...d, sets: [...d.sets, { ...(data as GymSet), weight_lbs: data.weight_lbs == null ? null : Number(data.weight_lbs) }] }));
  };
  const patchSet = async (s: GymSet, fields: Partial<GymSet>) => {
    g.setData((d) => ({ ...d, sets: d.sets.map((x) => (x.id === s.id ? { ...x, ...fields } : x)) }));
    const { error } = await g.supabase.from("gym_sets").update(fields).eq("id", s.id);
    onError(error?.message ?? null);
  };
  const removeSet = async (s: GymSet) => {
    g.setData((d) => ({ ...d, sets: d.sets.filter((x) => x.id !== s.id) }));
    const { error } = await g.supabase.from("gym_sets").delete().eq("id", s.id);
    onError(error?.message ?? null);
  };
  const addExercise = async () => {
    const e = await g.exerciseNamed(newEx);
    if (!e) return;
    setNewEx("");
    if (!exIds.includes(e.id)) setAdded((a) => [...a, e.id]);
  };
  const remove = async () => {
    if (!window.confirm(`Delete “${w.title}” on ${prettyDate(w.day, g.today)}? Its sets go too.`)) return;
    const { error } = await g.supabase.from("gym_workouts").delete().eq("id", w.id);
    onError(error?.message ?? null);
    onClose();
    await g.sync();
  };

  return (
    <section className="card min-w-0 space-y-4 p-4" aria-label="Workout">
      <div className="flex items-center justify-between gap-2">
        <button className="btn-ghost -ml-2 px-2 text-sm" onClick={onClose}>
          ← Back
        </button>
        <button className="btn-primary min-h-10 px-4" onClick={onClose}>
          Done
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
        <label className="block min-w-0 text-sm">
          <span className="text-stone-500">Workout</span>
          <input className="input mt-1" defaultValue={w.title} maxLength={80} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== w.title && patch({ title: e.target.value.trim() })} />
        </label>
        <label className="block text-sm">
          <span className="text-stone-500">Type</span>
          <select className="input mt-1" value={w.kind} onChange={(e) => patch({ kind: e.target.value as WorkoutKind })}>
            {WORKOUT_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.emoji} {k.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="text-stone-500">Day</span>
          <input type="date" className="input mt-1" value={w.day} max={g.today} onChange={(e) => e.target.value && patch({ day: e.target.value })} />
        </label>
      </div>

      <div className="flex flex-wrap gap-3">
        <label className="block w-28 text-sm">
          <span className="text-stone-500">Minutes</span>
          <input
            key={`m-${w.minutes}`}
            className="input tnum mt-1"
            inputMode="numeric"
            defaultValue={w.minutes ?? ""}
            onBlur={(e) => {
              const n = numOrNull(e.target.value);
              const v = n == null ? null : Math.max(0, Math.round(n));
              if (v !== w.minutes) patch({ minutes: v });
            }}
          />
        </label>
        {kind.recovery && (
          <div className="text-sm">
            <span className="text-stone-500">Quick</span>
            <div className="mt-1 flex gap-1" role="group" aria-label="Quick minutes">
              {[5, 10, 15, 20, 30].map((m) => (
                <button
                  key={m}
                  aria-pressed={w.minutes === m}
                  onClick={() => patch({ minutes: m })}
                  className={`h-11 min-w-11 rounded-full border px-2 text-sm ${w.minutes === m ? "border-orange-500 bg-orange-50 dark:bg-orange-950" : "border-stone-200 dark:border-stone-700"}`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
        )}
        {(kind.distance || w.distance_mi != null) && (
          <label className="block w-28 text-sm">
            <span className="text-stone-500">Miles</span>
            <input
              className="input tnum mt-1"
              inputMode="decimal"
              defaultValue={w.distance_mi ?? ""}
              onBlur={(e) => {
                const n = numOrNull(e.target.value);
                const v = n == null ? null : Math.max(0, Math.round(n * 100) / 100);
                if (v !== w.distance_mi) patch({ distance_mi: v });
              }}
            />
          </label>
        )}
        <div className="text-sm">
          <span className="text-stone-500">How it felt</span>
          <div className="mt-1 flex gap-1" role="group" aria-label="How it felt">
            {FEELS.map((f, i) => (
              <button
                key={f}
                aria-pressed={w.feel === i + 1}
                aria-label={`Felt ${i + 1} of 5`}
                onClick={() => patch({ feel: w.feel === i + 1 ? null : i + 1 })}
                className={`h-11 w-11 rounded-full border text-lg ${w.feel === i + 1 ? "border-orange-500 bg-orange-50 dark:bg-orange-950" : "border-stone-200 dark:border-stone-700"}`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>
      </div>

      {w.source === "screenshot" && <p className="text-sm text-stone-500">📷 From a screenshot{w.place ? ` · ${w.place}` : ""}</p>}
      {w.ext_id?.startsWith("apple:") && (
        <p className="text-sm text-stone-500">
          ⌚ From Apple Fitness
          {w.start_at ? ` · started ${new Date(w.start_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" })}` : ""}
          {w.calories ? ` · ${w.calories} cal` : ""}
          {w.avg_hr ? ` · avg ${w.avg_hr} bpm` : ""}
        </p>
      )}
      {(w.kind === "lift" || exIds.length > 0) && (
        <div className="space-y-4">
          {exIds.map((id) => {
            const ex = g.exerciseMap.get(id)!;
            const sets = mine.filter((s) => s.exercise_id === id);
            const last = lastTime(id, g.sets, g.workoutMap, w.id);
            return (
              <div key={id} className="rounded-xl border border-stone-200 p-3 dark:border-stone-800" role="group" aria-label={ex.name}>
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="min-w-0 truncate font-semibold">{ex.name}</h3>
                  {last && <span className="shrink-0 text-xs text-stone-500">Last time: {setsSummary(last.sets)}</span>}
                </div>
                {sets.length > 0 && (
                  <ol className="mt-2 space-y-1.5">
                    {sets.map((s, i) => (
                      <li key={s.id} className="flex items-center gap-2">
                        <span className="tnum w-6 text-sm text-stone-400">{i + 1}</span>
                        <input
                          className="input tnum w-20"
                          inputMode="decimal"
                          aria-label={`${ex.name} set ${i + 1} weight`}
                          placeholder="lbs"
                          defaultValue={s.weight_lbs ?? ""}
                          onBlur={(e) => {
                            const v = numOrNull(e.target.value);
                            if (v !== s.weight_lbs) patchSet(s, { weight_lbs: v == null ? null : Math.max(0, v) });
                          }}
                        />
                        <span className="text-stone-400">×</span>
                        <input
                          className="input tnum w-16"
                          inputMode="numeric"
                          aria-label={`${ex.name} set ${i + 1} reps`}
                          placeholder="reps"
                          defaultValue={s.reps ?? ""}
                          onBlur={(e) => {
                            const n = numOrNull(e.target.value);
                            const v = n == null ? null : Math.max(0, Math.round(n));
                            if (v !== s.reps) patchSet(s, { reps: v });
                          }}
                        />
                        <span className="w-9 shrink-0 sm:w-16">
                          {bests.has(s.id) && (
                            <span className="inline-block whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-900 dark:text-amber-200" title="New personal best">
                              🏆<span className="max-sm:sr-only"> Best</span>
                            </span>
                          )}
                        </span>
                        <button className="btn-ghost ml-auto h-10 w-10 shrink-0 px-0 text-stone-400" aria-label={`Remove ${ex.name} set ${i + 1}`} onClick={() => removeSet(s)}>
                          ✕
                        </button>
                      </li>
                    ))}
                  </ol>
                )}
                <button className="btn-outline mt-2 min-h-10 px-3 text-sm" onClick={() => addSet(id)} aria-label={`Add a ${ex.name} set`}>
                  + Set
                </button>
              </div>
            );
          })}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void addExercise();
            }}
          >
            <input className="input min-w-0 flex-1" list="gym-exercises" value={newEx} onChange={(e) => setNewEx(e.target.value)} placeholder="Add an exercise (Bench press…)" aria-label="Add an exercise" maxLength={60} />
            <button className="btn-outline shrink-0 px-4" disabled={!newEx.trim()}>
              Add
            </button>
            <datalist id="gym-exercises">
              {g.exercises.map((e) => (
                <option key={e.id} value={e.name} />
              ))}
            </datalist>
          </form>
        </div>
      )}

      <label className="block text-sm">
        <span className="text-stone-500">Notes</span>
        <textarea className="input mt-1 min-h-16" defaultValue={w.notes ?? ""} maxLength={2000} onBlur={(e) => (e.target.value.trim() || null) !== w.notes && patch({ notes: e.target.value.trim() || null })} />
      </label>
      <button className="btn-ghost text-sm text-red-600" onClick={remove}>
        Delete workout
      </button>
    </section>
  );
}

// ---- Routines ----------------------------------------------------------------------------------

function RoutinesTab({ g, onError }: { g: GymApi; onError: OnError }) {
  const [editing, setEditing] = useState<string | "new" | null>(null);
  return (
    <section className="card min-w-0 space-y-2 p-4" aria-label="Routines">
      <div className="flex items-center justify-between gap-2">
        <H2>Routines</H2>
        {editing !== "new" && (
          <button className="btn-outline min-h-10 px-3 text-sm" onClick={() => setEditing("new")}>
            + Add routine
          </button>
        )}
      </div>
      <p className="text-sm text-stone-500">A routine on set days puts “Gym: …” on Today. Finish that task, or start the routine here, and it counts as a workout.</p>
      {editing === "new" && <RoutineForm g={g} onError={onError} onDone={() => setEditing(null)} />}
      {g.routines.length === 0 && editing !== "new" && <p className="py-2 text-sm text-stone-500">No routines yet.</p>}
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {g.routines.map((r) =>
          editing === r.id ? (
            <li key={r.id} className="py-3">
              <RoutineForm g={g} r={r} onError={onError} onDone={() => setEditing(null)} />
            </li>
          ) : (
            <li key={r.id} className="py-1">
              <button className="flex w-full items-start gap-3 py-2 text-left" onClick={() => setEditing(r.id)}>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate font-medium ${r.active ? "" : "text-stone-400 line-through"}`}>{r.name}</span>
                  <span className="block truncate text-sm text-stone-500">
                    {daysLabel(r.weekdays)}
                    {r.start_time ? ` · ${clock(r.start_time)}` : ""}
                    {r.exercise_ids.length ? ` · ${r.exercise_ids.map((id) => g.exerciseMap.get(id)?.name).filter(Boolean).join(", ")}` : ""}
                  </span>
                </span>
                <span className="text-sm text-stone-400">Edit</span>
              </button>
            </li>
          ),
        )}
      </ul>
    </section>
  );
}

function RoutineForm({ g, r, onError, onDone }: { g: GymApi; r?: Routine; onError: OnError; onDone: () => void }) {
  const [name, setName] = useState(r?.name ?? "");
  const [days, setDays] = useState<number[]>(r?.weekdays ?? []);
  const [time, setTime] = useState(r?.start_time ?? "");
  const [exIds, setExIds] = useState<string[]>(r?.exercise_ids ?? []);
  const [active, setActive] = useState(r?.active ?? true);
  const [newEx, setNewEx] = useState("");
  const [busy, setBusy] = useState(false);

  const addEx = async () => {
    const e = await g.exerciseNamed(newEx);
    if (!e) return;
    setNewEx("");
    setExIds((ids) => (ids.includes(e.id) ? ids : [...ids, e.id]));
  };
  const move = (i: number, d: number) =>
    setExIds((ids) => {
      const out = [...ids];
      const j = i + d;
      if (j < 0 || j >= out.length) return ids;
      [out[i], out[j]] = [out[j], out[i]];
      return out;
    });
  const save = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    const row = { name: name.trim().slice(0, 60), weekdays: [...days].sort(), start_time: time || null, exercise_ids: exIds, active };
    const { error } = r
      ? await g.supabase.from("gym_routines").update(row).eq("id", r.id)
      : await g.supabase.from("gym_routines").insert({ ...row, user_id: g.userId, sort: g.routines.length });
    onError(error?.message ?? null);
    if (!error) {
      // A changed time or day: drop today's open task so it's remade to match.
      if (r) await g.supabase.from("tasks").delete().eq("gym_routine_id", r.id).eq("plan_date", g.today).in("status", ["todo", "doing"]);
      await g.sync();
      onDone();
    }
    setBusy(false);
  };
  const remove = async () => {
    if (!r || !window.confirm(`Delete the “${r.name}” routine? Workouts you logged stay.`)) return;
    await g.supabase.from("tasks").delete().eq("gym_routine_id", r.id).in("status", ["todo", "doing"]);
    const { error } = await g.supabase.from("gym_routines").delete().eq("id", r.id);
    onError(error?.message ?? null);
    await g.sync();
    onDone();
  };

  return (
    <form
      className="space-y-3 rounded-xl border border-stone-200 p-3 dark:border-stone-800"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label className="block text-sm">
        <span className="text-stone-500">Routine name</span>
        <input className="input mt-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="Push day" maxLength={60} required />
      </label>
      <div className="text-sm">
        <span className="text-stone-500">Days</span>
        <div className="mt-1 flex flex-wrap gap-1" role="group" aria-label="Days">
          {WEEKDAYS.map((d, i) => {
            const on = days.includes(i);
            return (
              <button
                type="button"
                key={d}
                aria-pressed={on}
                onClick={() => setDays(on ? days.filter((x) => x !== i) : [...days, i])}
                className={`min-h-10 min-w-11 rounded-full border px-2 text-sm font-medium ${on ? "border-orange-500 bg-orange-500 text-white" : "border-stone-300 text-stone-700 dark:border-stone-700 dark:text-stone-300"}`}
              >
                {d}
              </button>
            );
          })}
        </div>
      </div>
      <label className="block w-40 text-sm">
        <span className="text-stone-500">Time (optional)</span>
        <input type="time" className="input mt-1" value={time} onChange={(e) => setTime(e.target.value)} />
      </label>
      <div className="text-sm">
        <span className="text-stone-500">Exercises</span>
        {exIds.length > 0 && (
          <ol className="mt-1 space-y-1">
            {exIds.map((id, i) => (
              <li key={id} className="flex items-center gap-1">
                <span className="min-w-0 flex-1 truncate">
                  {i + 1}. {g.exerciseMap.get(id)?.name ?? "?"}
                </span>
                <button type="button" className="btn-ghost h-9 w-9 px-0" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
                  ↑
                </button>
                <button type="button" className="btn-ghost h-9 w-9 px-0" aria-label="Move down" disabled={i === exIds.length - 1} onClick={() => move(i, 1)}>
                  ↓
                </button>
                <button type="button" className="btn-ghost h-9 w-9 px-0 text-stone-400" aria-label={`Remove ${g.exerciseMap.get(id)?.name ?? "exercise"}`} onClick={() => setExIds(exIds.filter((x) => x !== id))}>
                  ✕
                </button>
              </li>
            ))}
          </ol>
        )}
        <div className="mt-1 flex gap-2">
          <input
            className="input min-w-0 flex-1"
            list="gym-exercises-r"
            value={newEx}
            onChange={(e) => setNewEx(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void addEx();
              }
            }}
            placeholder="Bench press"
            aria-label="Exercise to add"
            maxLength={60}
          />
          <button type="button" className="btn-outline shrink-0 px-4" disabled={!newEx.trim()} onClick={addEx}>
            Add
          </button>
          <datalist id="gym-exercises-r">
            {g.exercises.map((e) => (
              <option key={e.id} value={e.name} />
            ))}
          </datalist>
        </div>
      </div>
      {r && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-5 w-5" />
          Active (puts it on Today)
        </label>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primary px-4" disabled={!name.trim() || busy}>
          {r ? "Save" : "Add routine"}
        </button>
        <button type="button" className="btn-ghost px-3" onClick={onDone}>
          Cancel
        </button>
        {r && (
          <button type="button" className="btn-ghost ml-auto px-3 text-sm text-red-600" onClick={remove}>
            Delete
          </button>
        )}
      </div>
    </form>
  );
}

// ---- Progress ----------------------------------------------------------------------------------

function ProgressTab({ g, onError, thisWeek, history, streak }: { g: GymApi; onError: OnError; thisWeek: number; history: { start: string; count: number }[]; streak: number }) {
  const bests = useMemo(() => personalBests(g.sets, g.workoutMap), [g.sets, g.workoutMap]);
  const list = g.exercises.filter((e) => bests.has(e.id)).sort((a, b) => bests.get(b.id)!.strongest.day.localeCompare(bests.get(a.id)!.strongest.day));
  const [pick, setPick] = useState<string | null>(null);
  const chosen = pick && bests.has(pick) ? pick : (list[0]?.id ?? null);

  const setGoal = async (n: number) => {
    g.setData((d) => ({ ...d, goal: n }));
    const { error } = await g.supabase.from("gym_settings").upsert({ user_id: g.userId, weekly_goal: n });
    onError(error?.message ?? null);
  };

  const month = g.today.slice(0, 7);
  const monthWorkouts = g.workouts.filter((w) => w.day.startsWith(month));
  const monthDays = new Set(monthWorkouts.map((w) => w.day)).size;
  const miles = monthWorkouts.reduce((n, w) => n + (w.distance_mi ?? 0), 0);
  const minutes = monthWorkouts.reduce((n, w) => n + (w.minutes ?? 0), 0);
  const max = Math.max(g.goal, ...history.map((h) => h.count), 1);

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="card min-w-0 space-y-3 p-4" aria-label="Weekly goal">
        <div className="flex items-center justify-between gap-2">
          <H2>Weekly goal</H2>
          <label className="flex items-center gap-2 text-sm text-stone-500">
            Goal
            <select className="input w-auto py-1" value={g.goal} onChange={(e) => setGoal(Number(e.target.value))} aria-label="Workouts per week">
              {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                <option key={n} value={n}>
                  {n} a week
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="text-lg font-semibold">
          <span className="tnum">
            {thisWeek} of {g.goal}
          </span>{" "}
          this week {thisWeek >= g.goal ? "✅" : ""}
        </p>
        <div className="flex h-28 items-end gap-1.5 border-b border-stone-200 dark:border-stone-700" role="img" aria-label={`Last 8 weeks: ${history.map((h) => h.count).join(", ")} days`}>
          {history.map((h, i) => (
            <div key={h.start} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`Week of ${prettyDate(h.start, g.today)}: ${h.count}`}>
              <span className="tnum text-xs text-stone-500">{h.count || ""}</span>
              <div
                className={`w-full rounded-t ${h.count >= g.goal ? "bg-orange-500" : "bg-stone-300 dark:bg-stone-700"} ${i === history.length - 1 ? "opacity-100" : "opacity-90"}`}
                style={{ height: `${(h.count / max) * 80}%`, minHeight: h.count ? 4 : 0 }}
              />
            </div>
          ))}
        </div>
        <div className="tnum -mt-2 flex justify-between text-xs text-stone-400" aria-hidden>
          <span>{prettyDate(history[0].start, g.today)}</span>
          <span>This week</span>
        </div>
        <p className="text-sm text-stone-500">
          Orange weeks hit the goal. {streak > 0 ? `Streak: ${streak} week${streak === 1 ? "" : "s"}.` : "Hit it this week to start a streak."}
        </p>
        <p className="text-sm text-stone-500">
          This month: {monthDays} day{monthDays === 1 ? "" : "s"}
          {minutes ? ` · ${minutes} min` : ""}
          {miles ? ` · ${Math.round(miles * 10) / 10} mi` : ""}
        </p>
      </section>

      <section className="card min-w-0 space-y-3 p-4" aria-label="Personal bests">
        <H2>Personal bests</H2>
        {list.length === 0 && <p className="text-sm text-stone-500">Log a lift with weight and reps and your bests show up here.</p>}
        {chosen && <ProgressChart points={progressLine(chosen, g.sets, g.workoutMap)} name={g.exerciseMap.get(chosen)?.name ?? ""} today={g.today} />}
        <ul className="divide-y divide-stone-100 dark:divide-stone-800">
          {list.map((e) => {
            const b = bests.get(e.id)!;
            return (
              <li key={e.id}>
                <button className={`flex w-full items-baseline gap-2 py-2 text-left ${chosen === e.id ? "font-semibold" : ""}`} aria-pressed={chosen === e.id} onClick={() => setPick(e.id)}>
                  <span className="min-w-0 flex-1 truncate">{e.name}</span>
                  <span className="tnum shrink-0 text-sm">
                    {b.heaviest.weight} × {b.heaviest.reps}
                  </span>
                  <span className="tnum w-24 shrink-0 text-right text-xs text-stone-500">~{b.strongest.e1rm} max</span>
                </button>
              </li>
            );
          })}
        </ul>
        {list.length > 0 && <p className="text-xs text-stone-400">“max” is an estimated one-rep max from your best set (weight × (1 + reps ÷ 30)).</p>}
      </section>

      <RecoveryCard g={g} weekStart={history[history.length - 1].start} />
      <MembershipCard g={g} monthDays={monthDays} />
    </div>
  );
}

function RecoveryCard({ g, weekStart }: { g: GymApi; weekStart: string }) {
  const week = recoveryIn(g.workouts, weekStart, g.today);
  const month = recoveryIn(g.workouts, g.today.slice(0, 8) + "01", g.today);
  const kinds = WORKOUT_KINDS.filter((k) => k.recovery);
  return (
    <section className="card min-w-0 space-y-2 p-4 md:col-span-2" aria-label="Recovery">
      <H2>Recovery</H2>
      {month.sessions === 0 ? (
        <p className="text-sm text-stone-500">Sauna, steam room, cold plunge and hot tub sessions show up here. Log one from the Log tab. They don&apos;t count toward your workout goal.</p>
      ) : (
        <>
          <p>
            This week: <span className="tnum font-semibold">{week.sessions}</span> session{week.sessions === 1 ? "" : "s"}
            {week.minutes ? (
              <>
                , <span className="tnum font-semibold">{week.minutes}</span> min
              </>
            ) : null}
          </p>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-stone-600 dark:text-stone-400">
            {kinds
              .filter((k) => month.byKind.has(k.id))
              .map((k) => {
                const v = month.byKind.get(k.id)!;
                return (
                  <li key={k.id}>
                    <span aria-hidden>{k.emoji}</span> {k.label}: <span className="tnum">{v.sessions}</span>× this month{v.minutes ? `, ${v.minutes} min` : ""}
                  </li>
                );
              })}
          </ul>
        </>
      )}
    </section>
  );
}

/** One exercise's estimated max over time: a single line, so no legend; dots carry the values. */
function ProgressChart({ points, name, today }: { points: { day: string; value: number }[]; name: string; today: string }) {
  const [hover, setHover] = useState<number | null>(null);
  if (points.length < 2) return <p className="text-sm text-stone-500">{name}: log it again to see a progress line.</p>;
  const W = 320;
  const H = 120;
  const pad = { l: 34, r: 10, t: 10, b: 18 };
  const vals = points.map((p) => p.value);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const span = hi - lo || 10;
  const y0 = lo - span * 0.15;
  const y1 = hi + span * 0.15;
  const x = (i: number) => pad.l + (i / (points.length - 1)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - y0) / (y1 - y0)) * (H - pad.t - pad.b);
  const h = hover == null ? null : points[hover];
  const first = points[0].value;
  const last = points[points.length - 1].value;
  return (
    <figure className="space-y-1">
      <figcaption className="flex items-baseline justify-between gap-2 text-sm">
        <span className="min-w-0 truncate font-medium">{name}</span>
        <span className="tnum shrink-0 text-stone-500">
          {h ? `${prettyDate(h.day, today)}: ~${h.value} lb` : `${last - first >= 0 ? "+" : ""}${last - first} lb since ${prettyDate(points[0].day, today)}`}
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${name} estimated max: ${points.map((p) => `${p.day} ${p.value}`).join(", ")}`} onMouseLeave={() => setHover(null)}>
        {[lo, hi].map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className="stroke-stone-200 dark:stroke-stone-800" strokeWidth={1} />
            <text x={pad.l - 4} y={y(v) + 3} textAnchor="end" className="fill-stone-400 text-[9px]">
              {v}
            </text>
          </g>
        ))}
        <polyline fill="none" className="stroke-orange-500" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")} />
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} className="stroke-stone-300 dark:stroke-stone-600" strokeWidth={1} />}
        {points.map((p, i) => (
          <g key={p.day} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}>
            <rect x={x(i) - 12} y={pad.t} width={24} height={H - pad.t - pad.b} fill="transparent" />
            <circle cx={x(i)} cy={y(p.value)} r={hover === i ? 5 : 4} className="fill-orange-500 stroke-white dark:stroke-stone-900" strokeWidth={2} />
          </g>
        ))}
        <text x={pad.l} y={H - 4} className="fill-stone-400 text-[9px]">
          {prettyDate(points[0].day, today)}
        </text>
        <text x={W - pad.r} y={H - 4} textAnchor="end" className="fill-stone-400 text-[9px]">
          {prettyDate(points[points.length - 1].day, today)}
        </text>
      </svg>
    </figure>
  );
}

function MembershipCard({ g, monthDays }: { g: GymApi; monthDays: number }) {
  const b = g.bill;
  const mine = b ? (b.share ?? b.amount) : 0;
  return (
    <section className="card min-w-0 space-y-2 p-4 md:col-span-2" aria-label="Membership">
      <H2>Membership</H2>
      {b ? (
        <>
          <p>
            {b.name}: <span className="tnum font-semibold">{money(b.amount)}</span>/mo
            {b.share != null && b.share !== b.amount ? (
              <>
                {" "}
                · your share <span className="tnum font-semibold">{money(b.share)}</span>
                {b.split_with ? ` (split with ${b.split_with})` : ""}
              </>
            ) : null}
          </p>
          <p className="text-sm text-stone-500">{monthDays ? `About ${money(Math.round((mine / monthDays) * 100) / 100)} a visit this month.` : "No visits yet this month."}</p>
          <Link href="/money" className="text-sm underline underline-offset-2">
            Change it in Money →
          </Link>
        </>
      ) : (
        <p className="text-sm text-stone-500">
          Add your membership as a bill in{" "}
          <Link href="/money" className="underline underline-offset-2">
            Money
          </Link>{" "}
          with “gym” in the name or category. If you split it, set your share there and it shows up here.
        </p>
      )}
    </section>
  );
}

