"use client";
// Goals are private. Nothing on this screen calls Claude or any third party.
import { useEffect, useState } from "react";
import { Sheet } from "@/components/Sheet";
import { useData } from "@/components/DataProvider";
import { DEFAULT_SWAPS, goalStats, HELP_LINES } from "@/lib/goals";
import { prettyDate } from "@/lib/time";
import type { Goal } from "@/lib/types";

export function GoalsView() {
  const { goals, checkins, today, checkin, ready } = useData();
  const [slipFor, setSlipFor] = useState<Goal | null>(null);
  const [cravingFor, setCravingFor] = useState<Goal | null>(null);
  const [editing, setEditing] = useState<Partial<Goal> | null>(null);

  return (
    <div className="mx-auto max-w-3xl">
      <header className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Goals</h1>
        <button className="btn-outline" onClick={() => setEditing({ name: "", kind: "quit", started_on: today, swaps: DEFAULT_SWAPS })}>
          Add goal
        </button>
      </header>

      {ready && goals.length === 0 && (
        <div className="card p-6 text-center">
          <p className="mb-1 text-stone-600 dark:text-stone-400">No goals yet.</p>
          <p className="mb-4 text-sm text-stone-500">Track a habit you&apos;re quitting or building. Only you can see this page.</p>
          <button className="btn-primary" onClick={() => setEditing({ name: "", kind: "quit", started_on: today, swaps: DEFAULT_SWAPS })}>
            Add your first goal
          </button>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {goals.map((g) => {
          const s = goalStats(g, checkins, today);
          const kept = s.todayCheckin?.kept;
          return (
            <section key={g.id} className="card p-5" aria-label={g.name}>
              <div className="flex items-start justify-between">
                <h2 className="text-lg font-semibold">{g.name}</h2>
                <button className="btn-ghost min-h-11 px-3 text-sm" onClick={() => setEditing(g)}>
                  Edit
                </button>
              </div>
              <div className="my-3">
                <div className="tnum text-7xl font-bold leading-none tracking-tight">{s.dayCount}</div>
                <div className="mt-1 text-stone-500">
                  {s.dayCount === 1 ? "day" : "days"} {s.lastSlip ? "since last slip" : `since ${prettyDate(g.started_on, today)}`}
                </div>
              </div>
              <div className="tnum mb-4 flex flex-wrap gap-x-4 gap-y-1 text-sm text-stone-600 dark:text-stone-400">
                <span>Best: {s.best}</span>
                {s.savedSoFar !== null && <span>Saved so far: ${s.savedSoFar.toLocaleString()}</span>}
              </div>

              <div className="mb-2 text-sm font-medium">Kept it today?</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  className={`btn ${kept === true ? "bg-green-600 text-white" : "bg-stone-100 dark:bg-stone-800"}`}
                  onClick={() => checkin(g.id, true)}
                >
                  Yes
                </button>
                <button
                  className={`btn ${kept === false ? "bg-stone-700 text-white" : "bg-stone-100 dark:bg-stone-800"}`}
                  onClick={async () => {
                    await checkin(g.id, false);
                    setSlipFor(g);
                  }}
                >
                  No
                </button>
              </div>
              <button className="btn-outline mt-3 w-full" onClick={() => setCravingFor(g)}>
                I&apos;m having a craving
              </button>
            </section>
          );
        })}
      </div>

      <HelpLines />

      <Sheet open={!!slipFor} onClose={() => setSlipFor(null)} title="Logged. Counter resets, that's all.">
        {slipFor && <WhyAndSwaps goal={slipFor} />}
        <button className="btn-primary mt-4 w-full" onClick={() => setSlipFor(null)}>
          Tomorrow is day one
        </button>
        <HelpLines />
      </Sheet>

      <Sheet open={!!cravingFor} onClose={() => setCravingFor(null)} title="Ride it out">
        {cravingFor && (
          <>
            <Timer minutes={10} />
            <WhyAndSwaps goal={cravingFor} />
            <HelpLines />
          </>
        )}
      </Sheet>

      <GoalEditor goal={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

export function HelpLines() {
  return (
    <p className="mt-6 text-center text-xs text-stone-500">
      {HELP_LINES.map((h, i) => (
        <span key={h.tel}>
          {i > 0 && " · "}
          <a className="underline" href={h.tel}>
            {h.label}
          </a>
        </span>
      ))}
    </p>
  );
}

function WhyAndSwaps({ goal }: { goal: Goal }) {
  return (
    <div className="space-y-4">
      <div>
        <div className="mb-1 text-sm font-semibold uppercase tracking-wide text-stone-500">Your why</div>
        <p className="text-lg leading-relaxed">{goal.why || <span className="text-stone-400">Add your why in Edit. You&apos;ll want it here.</span>}</p>
      </div>
      {goal.swaps?.length > 0 && (
        <div>
          <div className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">Do this instead</div>
          <ul className="grid gap-2 sm:grid-cols-2">
            {goal.swaps.map((s) => (
              <li key={s} className="rounded-xl bg-stone-100 px-4 py-3 text-base font-medium dark:bg-stone-800">
                {s}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Timer({ minutes }: { minutes: number }) {
  const [left, setLeft] = useState(minutes * 60);
  const [running, setRunning] = useState(true);
  useEffect(() => {
    if (!running || left <= 0) return;
    const id = setInterval(() => setLeft((l) => Math.max(0, l - 1)), 1000);
    return () => clearInterval(id);
  }, [running, left]);
  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, "0");
  return (
    <div className="mb-5 rounded-2xl bg-stone-100 p-5 text-center dark:bg-stone-800">
      <div className="tnum text-6xl font-bold">
        {mm}:{ss}
      </div>
      <p className="mt-1 text-sm text-stone-500">{left === 0 ? "You made it through. It passes." : "Cravings peak and fade. Wait it out."}</p>
      <div className="mt-3 flex justify-center gap-2">
        <button className="btn-outline" onClick={() => setRunning((r) => !r)} disabled={left === 0}>
          {running ? "Pause" : "Resume"}
        </button>
        <button
          className="btn-ghost"
          onClick={() => {
            setLeft(minutes * 60);
            setRunning(true);
          }}
        >
          Restart
        </button>
      </div>
    </div>
  );
}

function GoalEditor({ goal, onClose }: { goal: Partial<Goal> | null; onClose: () => void }) {
  if (!goal) return null;
  return <GoalForm key={goal.id ?? "new"} goal={goal} onClose={onClose} />;
}

function GoalForm({ goal, onClose }: { goal: Partial<Goal>; onClose: () => void }) {
  const { saveGoal } = useData();
  const [name, setName] = useState(goal.name ?? "");
  const [startedOn, setStartedOn] = useState(goal.started_on ?? "");
  const [why, setWhy] = useState(goal.why ?? "");
  const [swaps, setSwaps] = useState((goal.swaps ?? []).join("\n"));
  const [money, setMoney] = useState(goal.money_per_day != null ? String(goal.money_per_day) : "");
  const [category, setCategory] = useState(goal.money_category ?? "");
  const [error, setError] = useState<string | null>(null);

  const save = async (archived = false) => {
    if (!name.trim() || !startedOn) {
      setError("Name and start date are needed.");
      return;
    }
    const err = await saveGoal({
      id: goal.id,
      name: name.trim(),
      kind: goal.kind ?? "quit",
      started_on: startedOn,
      why: why.trim() || null,
      swaps: swaps.split("\n").map((s) => s.trim()).filter(Boolean),
      money_per_day: money ? Number(money) : null,
      money_category: category.trim() || null,
      archived,
    });
    if (err) setError(err);
    else onClose();
  };

  return (
    <Sheet open onClose={onClose} title={goal.id ? "Edit goal" : "New goal"}>
      <div className="space-y-3">
        <label className="block text-sm">
          <span className="mb-1 block text-stone-500">Name</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-stone-500">Started on</span>
          <input type="date" className="input" value={startedOn} onChange={(e) => setStartedOn(e.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-stone-500">Why (shown on hard days)</span>
          <textarea className="input min-h-24" value={why} onChange={(e) => setWhy(e.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-stone-500">Swaps (one per line)</span>
          <textarea className="input min-h-24" value={swaps} onChange={(e) => setSwaps(e.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-stone-500">Money per day it used to cost (optional)</span>
          <input type="number" inputMode="decimal" min={0} className="input tnum" value={money} onChange={(e) => setMoney(e.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-stone-500">Spending category to watch in Money (optional)</span>
          <input className="input" placeholder="e.g. Sports Betting" value={category} onChange={(e) => setCategory(e.target.value)} />
        </label>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="btn-primary w-full" onClick={() => save(false)}>
          Save
        </button>
        {goal.id && (
          <button className="btn-ghost w-full text-stone-500" onClick={() => save(true)}>
            Archive goal
          </button>
        )}
      </div>
    </Sheet>
  );
}
