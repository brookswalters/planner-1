"use client";
import Link from "next/link";
import { FocusHours } from "@/components/focus/FocusHours";
import { daysJournaled, type JournalEntry } from "@/lib/journal";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useData } from "@/components/DataProvider";
import { supabaseBrowser } from "@/lib/supabase/client";
import {
  cleanPriorities,
  computeMetrics,
  mondayOf,
  pct,
  rolledOutOf,
  weekToReview,
  type ReviewCheckin,
  type ReviewDay,
  type ReviewGoal,
  type ReviewMetrics,
  type ReviewTask,
} from "@/lib/review";
import { addDays, ctToISO } from "@/lib/time";
import { hoursLabel } from "@/lib/play";
import { moneyWeek, money as usd, type Account, type Entry } from "@/lib/money";

type Saved = { week_start: string; metrics: ReviewMetrics; summary: string | null; try_next: string | null };

const md = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
};
const range = (ws: string) => `${md(ws)} – ${md(addDays(ws, 6))}`;

export function ReviewView() {
  const supabase = supabaseBrowser();
  const { today, userId, someday, slipping } = useData();
  const thisMonday = mondayOf(today);
  const [week, setWeek] = useState(() => weekToReview(today));
  const [metrics, setMetrics] = useState<ReviewMetrics | null>(null);
  const [homeOn, setHomeOn] = useState(false);
  const [history, setHistory] = useState<Saved[]>([]);
  const [summary, setSummary] = useState<{ summary: string | null; try_next: string | null }>({ summary: null, try_next: null });
  const [plan, setPlan] = useState<string[]>(["", "", ""]);
  const [planSaved, setPlanSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState<"summary" | "plan" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  const load = useCallback(
    async (ws: string) => {
      if (!userId) return;
      const n = ++seq.current;
      const we = addDays(ws, 6);
      const from = ctToISO(ws, 0);
      const to = ctToISO(addDays(we, 1), 0);
      const [tasksR, plansR, rolledR, goalsR, checkR, reviewsR, nextR, memR, msetR, entR, acctR, homeR, playR, journalR] = await Promise.all([
        supabase
          .from("tasks")
          .select("id, status, area, plan_date, completed_at")
          .or(`and(plan_date.gte.${ws},plan_date.lte.${we}),and(completed_at.gte."${from}",completed_at.lt."${to}")`),
        supabase.from("day_plans").select("plan_date, top3, shutdown_done").gte("plan_date", addDays(ws, -120)).lte("plan_date", we),
        // Unfinished tasks that rolled forward out of the week: they were planned in it and missed.
        supabase
          .from("tasks")
          .select("id, status, area, plan_date, completed_at, rollover_count")
          .gt("plan_date", we)
          .gt("rollover_count", 0)
          .lt("created_at", to)
          .neq("status", "dropped")
          .limit(500),
        supabase.from("goals").select("id, started_on, money_per_day").eq("archived", false),
        // Kept/slipped only: the review never reads Goals notes.
        supabase.from("goal_checkins").select("goal_id, day, kept").gte("day", ws).lte("day", we),
        supabase
          .from("weekly_reviews")
          .select("week_start, metrics, summary, try_next")
          .order("week_start", { ascending: false })
          .limit(52),
        supabase.from("week_plans").select("priorities").eq("week_start", addDays(ws, 7)).maybeSingle(),
        // Count only (no titles); errors before the Memories SQL update runs, which leaves it blank.
        supabase.from("memories").select("id", { count: "exact", head: true }).gte("happened_on", ws).lte("happened_on", we),
        // Money: bills due this week and what cleared (owner-only rows; numbers stay on this page).
        supabase.from("money_settings").select("set_up_at").maybeSingle(),
        supabase
          .from("money_entries")
          .select("kind, amount, on_date, done, cleared_on, account_id")
          .or(`and(on_date.gte.${ws},on_date.lte.${we}),and(cleared_on.gte.${ws},cleared_on.lte.${we})`),
        supabase.from("accounts").select("id, kind"),
        // Home: counted from area "home" tasks once Home is set up (errors before the Home SQL runs).
        supabase.from("home_settings").select("set_up_at").maybeSingle(),
        // Play: minutes of video games this week (errors before the Play SQL runs, which leaves it blank).
        supabase.from("game_sessions").select("minutes").gte("played_on", ws).lte("played_on", we),
        supabase.from("journal").select("day, line, entry").gte("day", ws).lte("day", we),
      ]);
      if (n !== seq.current) return;
      setHomeOn(!homeR.error && !!homeR.data?.set_up_at);
      if (tasksR.error) {
        setError("Couldn't load this week. Pull to refresh or try again.");
        return;
      }
      const tasks = (tasksR.data ?? []) as ReviewTask[];
      const seen = new Set(tasks.map((t) => t.id));
      for (const t of (rolledR.data ?? []) as (ReviewTask & { rollover_count: number | null })[]) {
        if (seen.has(t.id) || !rolledOutOf(t, ws)) continue;
        // Finished after the week still means missed in the week.
        tasks.push({ id: t.id, status: t.status === "done" ? "todo" : t.status, area: t.area, plan_date: null, completed_at: null, missed: true });
        seen.add(t.id);
      }
      const dayPlans = (plansR.data ?? []) as ReviewDay[];
      // Top 3 picks that later slid out of the week still count toward the hit rate.
      const have = new Set(tasks.map((t) => t.id));
      const missing = [...new Set(dayPlans.filter((d) => d.plan_date >= ws).flatMap((d) => d.top3 ?? []))].filter((id) => !have.has(id));
      if (missing.length) {
        const { data } = await supabase.from("tasks").select("id, status, area, plan_date, completed_at").in("id", missing);
        tasks.push(...((data ?? []) as ReviewTask[]).map((t) => ({ ...t, plan_date: null, missed: true })));
      }
      if (n !== seq.current) return;

      let saved = ((reviewsR.data ?? []) as Saved[]).map((r) => ({ ...r }));
      const mine = saved.find((r) => r.week_start === ws);
      // A week freezes once it's been over for a day and has been saved; until then it's counted live.
      const frozen = !!mine && we < addDays(today, -1);
      const m = frozen
        ? mine!.metrics
        : computeMetrics({
            weekStart: ws,
            today,
            tasks,
            dayPlans,
            goals: (goalsR.data ?? []) as ReviewGoal[],
            checkins: (checkR.data ?? []) as ReviewCheckin[],
            memories: memR.error ? null : (memR.count ?? 0),
            home: !homeR.error && !!homeR.data?.set_up_at,
            journalDays: journalR.error ? null : daysJournaled((journalR.data ?? []) as JournalEntry[], ws, we),
            playMinutes: playR.error ? null : (playR.data ?? []).reduce((a, x) => a + Number(x.minutes), 0),
            money: msetR.data?.set_up_at ? moneyWeek((entR.data ?? []) as Entry[], (acctR.data ?? []) as Account[], ws) : null,
          });
      if (!frozen && ws <= today) {
        const empty = m.tasks_planned === 0 && m.days_planned === 0 && m.goal_days === 0;
        if (!empty || mine) {
          await supabase
            .from("weekly_reviews")
            .upsert({ user_id: userId, week_start: ws, metrics: m }, { onConflict: "user_id,week_start" });
          saved = mine
            ? saved.map((r) => (r.week_start === ws ? { ...r, metrics: m } : r))
            : [{ week_start: ws, metrics: m, summary: null, try_next: null }, ...saved];
        }
      }
      if (n !== seq.current) return;
      setMetrics(m);
      setHistory(saved);
      setSummary({ summary: mine?.summary ?? null, try_next: mine?.try_next ?? null });
      const next = cleanPriorities(nextR.data?.priorities).map((p) => p.text);
      setPlan([0, 1, 2].map((i) => next[i] ?? ""));
      setPlanSaved(next.length ? "saved" : null);
      setError(null);
    },
    [supabase, userId, today],
  );

  useEffect(() => {
    // Fetching on week change; state is set after the network answers.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load(week);
  }, [load, week]);

  const writeSummary = async () => {
    if (!metrics) return;
    setBusy("summary");
    setError(null);
    try {
      const r = await fetch("/api/review/summary", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ metrics }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Couldn't write the summary.");
      setSummary({ summary: j.summary, try_next: j.try_next });
      setHistory((h) => h.map((x) => (x.week_start === week ? { ...x, summary: j.summary, try_next: j.try_next } : x)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const nextWeek = addDays(week, 7);
  const savePlan = async () => {
    if (!userId) return;
    setBusy("plan");
    const priorities = cleanPriorities(plan);
    // Keep check marks on priorities that didn't change.
    const { data: prev } = await supabase.from("week_plans").select("priorities").eq("week_start", nextWeek).maybeSingle();
    const old = cleanPriorities(prev?.priorities);
    const merged = priorities.map((p) => ({ ...p, done: old.find((o) => o.text === p.text)?.done ?? false }));
    const { error: e } = await supabase
      .from("week_plans")
      .upsert({ user_id: userId, week_start: nextWeek, priorities: merged }, { onConflict: "user_id,week_start" });
    setBusy(null);
    if (e) setError(e.message);
    else setPlanSaved("just");
  };

  const suggestions = useMemo(() => {
    const titles = [...slipping, ...someday].map((t) => t.title);
    return [...new Set(titles)].filter((t) => !plan.includes(t)).slice(0, 6);
  }, [slipping, someday, plan]);

  const addSuggestion = (t: string) => {
    const i = plan.findIndex((p) => !p.trim());
    if (i === -1) return;
    setPlan((p) => p.map((x, j) => (j === i ? t : x)));
    setPlanSaved(null);
  };

  const m = metrics;
  const isCurrent = week === thisMonday;
  const nextLabel = nextWeek === thisMonday ? "this week" : nextWeek < thisMonday ? `the week of ${md(nextWeek)}` : "next week";

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <Link href="/week" className="inline-flex min-h-11 items-center text-sm text-stone-500 hover:underline">
            ← Week
          </Link>
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Weekly review</h1>
          <p className="text-stone-500">
            {range(week)}
            {isCurrent && " · so far"}
          </p>
        </div>
        <div className="flex gap-2">
          <button className="btn-outline min-h-11 px-3" onClick={() => setWeek(addDays(week, -7))} aria-label="Previous week">
            ‹
          </button>
          <button
            className="btn-outline min-h-11 px-3 disabled:opacity-40"
            onClick={() => setWeek(addDays(week, 7))}
            disabled={week >= thisMonday}
            aria-label="Next week"
          >
            ›
          </button>
        </div>
      </header>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}

      {/* The numbers */}
      <section aria-label="This week in numbers" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat
          label="Tasks done"
          value={m ? `${m.tasks_done}` : "–"}
          sub={m ? `of ${m.tasks_planned} planned${m.work_done ? ` · ${m.work_done} work` : ""}` : ""}
        />
        <Stat
          label="Days planned"
          value={m ? `${m.days_planned}/${m.days_in}` : "–"}
          sub={m ? (m.streak ? `${m.streak}-day streak` : "No streak going") : ""}
        />
        <Stat
          label="Top 3 hit rate"
          value={m ? (pct(m.top3_done, m.top3_set) === null ? "–" : `${pct(m.top3_done, m.top3_set)}%`) : "–"}
          sub={m ? `${m.top3_done} of ${m.top3_set} picks` : ""}
        />
        <Stat
          label="Goal days kept"
          value={m ? (m.goal_days ? `${m.goal_days_kept}/${m.goal_days}` : "–") : "–"}
          sub={m && !m.goal_days ? "No goals running" : "across your goals"}
        />
        <Stat
          label="Money not spent"
          value={m?.money_saved != null ? `$${Math.round(m.money_saved)}` : "–"}
          sub={m?.money_saved != null ? "from goal days kept" : "Add $/day to a goal"}
        />
        {m?.debt_paid != null ? (
          <Link href="/money" className="contents">
            <Stat label="Debt paid down" value={usd(m.debt_paid)} sub="card and loan payments" />
          </Link>
        ) : (
          <Stat label="Debt paid down" value="–" sub="Set up Money" muted />
        )}
        {m?.bills_due != null ? (
          <Link href="/money" className="contents">
            <Stat
              label="Bills on time"
              value={m.bills_due ? `${m.bills_on_time}/${m.bills_due}` : "–"}
              sub={m.bills_due ? "paid by their due date" : "No bills due"}
            />
          </Link>
        ) : (
          <Stat label="Bills on time" value="–" sub="Set up Money" muted />
        )}
        {m?.home_planned != null ? (
          <Link href="/home" className="contents">
            <Stat
              label="Home"
              value={m.home_planned ? `${m.home_done ?? 0}/${m.home_planned}` : "–"}
              sub={m.home_planned ? "chores and upkeep done" : "Nothing due this week"}
            />
          </Link>
        ) : (
          <Stat label="Home" value="–" sub={homeOn ? "Not counted that week" : "Set up Home"} muted />
        )}
        {m?.memories != null ? (
          <Link href="/memories" className="contents">
            <Stat label="Memories made" value={String(m.memories)} sub={m.memories ? "games, trips, nights out" : "Log one in Memories"} />
          </Link>
        ) : (
          <Stat label="Memories made" value="–" sub="Comes with Memories" muted />
        )}
        {m?.play_minutes != null ? (
          <Link href="/play" className="contents">
            <Stat label="Played" value={hoursLabel(m.play_minutes)} sub="video games" />
          </Link>
        ) : (
          <Stat label="Played" value="–" sub="Comes with Play" muted />
        )}
        {m?.journal_days != null ? (
          <Link href="/journal" className="contents">
            <Stat label="Journaled" value={`${m.journal_days} of ${m.days_in}`} sub="days" />
          </Link>
        ) : (
          <Stat label="Journaled" value="–" sub="Comes with Journal" muted />
        )}
      </section>

      {/* Claude's summary */}
      <section className="card p-4" aria-label="Summary">
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Summary</h2>
          {summary.summary && (
            <button className="btn-ghost min-h-11 px-3 text-sm" onClick={writeSummary} disabled={busy === "summary" || !m}>
              {busy === "summary" ? "Writing…" : "Rewrite"}
            </button>
          )}
        </div>
        {summary.summary ? (
          <>
            <p className="text-lg leading-relaxed">{summary.summary}</p>
            {summary.try_next && (
              <p className="mt-3 rounded-lg bg-stone-100 px-3 py-2 dark:bg-stone-800">
                <span className="font-semibold">Try next week: </span>
                {summary.try_next}
              </p>
            )}
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn-primary" onClick={writeSummary} disabled={busy === "summary" || !m}>
              {busy === "summary" ? "Writing…" : "Write my summary"}
            </button>
            <p className="text-sm text-stone-500">
              Claude sees only the numbers above, minus Money and hours played. No task names, goal names or notes.
            </p>
          </div>
        )}
      </section>

      <FocusHours weekStart={week} />
      <Trend history={history} selected={week} onPick={setWeek} />

      {/* Plan next week */}
      <section className="card p-4" aria-label="Plan next week">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Plan {nextLabel}</h2>
        <p className="mb-3 mt-1 text-stone-500">
          Pick 3 priorities. They show on Today from Monday {md(nextWeek)}.{" "}
          <Link href="/plan" className="font-medium text-green-800 underline-offset-2 hover:underline dark:text-green-400">
            Plan each day →
          </Link>
        </p>
        <div className="space-y-2">
          {plan.map((p, i) => (
            <div key={i} className="flex items-center gap-3">
              <span className="tnum w-5 text-xl font-bold text-stone-300 dark:text-stone-600">{i + 1}</span>
              <input
                className="input flex-1"
                value={p}
                maxLength={140}
                placeholder={["The one that matters most", "Second priority", "Third priority"][i]}
                aria-label={`Priority ${i + 1}`}
                onChange={(e) => {
                  const v = e.target.value;
                  setPlan((list) => list.map((x, j) => (j === i ? v : x)));
                  setPlanSaved(null);
                }}
              />
            </div>
          ))}
        </div>
        {suggestions.length > 0 && plan.some((p) => !p.trim()) && (
          <div className="mt-3 flex flex-wrap gap-2">
            <span className="self-center text-sm text-stone-500">From your lists:</span>
            {suggestions.map((t) => (
              <button
                key={t}
                className="min-h-11 rounded-full border border-stone-300 px-3 text-sm dark:border-stone-700"
                onClick={() => addSuggestion(t)}
              >
                + {t}
              </button>
            ))}
          </div>
        )}
        <div className="mt-3 flex items-center gap-3">
          <button className="btn-primary" onClick={savePlan} disabled={busy === "plan" || !plan.some((p) => p.trim())}>
            {busy === "plan" ? "Saving…" : "Save priorities"}
          </button>
          {planSaved === "just" && <span className="text-sm text-green-700 dark:text-green-400">Saved. See you Monday.</span>}
          {planSaved === "saved" && <span className="text-sm text-stone-500">Saved</span>}
        </div>
      </section>
    </div>
  );
}

function Stat({ label, value, sub, muted }: { label: string; value: string; sub: string; muted?: boolean }) {
  return (
    <div className={`card p-3 ${muted ? "opacity-60" : ""}`}>
      <div className="text-xs font-semibold uppercase tracking-wide text-stone-500">{label}</div>
      <div className="tnum mt-1 text-3xl font-bold leading-none">{value}</div>
      <div className="mt-1 text-sm text-stone-500">{sub}</div>
    </div>
  );
}

const MEASURES = {
  done: {
    label: "Tasks done",
    get: (m: ReviewMetrics) => m.tasks_done,
    fmt: (v: number) => `${v}`,
    max: (vals: number[]) => Math.max(5, ...vals),
  },
  top3: { label: "Top 3 %", get: (m: ReviewMetrics) => pct(m.top3_done, m.top3_set) ?? 0, fmt: (v: number) => `${v}%`, max: () => 100 },
  planned: { label: "Days planned", get: (m: ReviewMetrics) => m.days_planned, fmt: (v: number) => `${v}/7`, max: () => 7 },
} as const;
type Measure = keyof typeof MEASURES;

/** Week-by-week bars, oldest on the left. One series at a time; tap a bar to open that week. */
function Trend({ history, selected, onPick }: { history: Saved[]; selected: string; onPick: (ws: string) => void }) {
  const [measure, setMeasure] = useState<Measure>("done");
  const [hover, setHover] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const weeks = useMemo(() => [...history].sort((a, b) => a.week_start.localeCompare(b.week_start)), [history]);
  const M = MEASURES[measure];
  const vals = weeks.map((w) => M.get(w.metrics));
  const max = M.max(vals);

  useEffect(() => {
    scroller.current?.scrollTo({ left: scroller.current.scrollWidth });
  }, [weeks.length]);

  if (weeks.length < 2) {
    return (
      <section className="card p-4" aria-label="Trend">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Trend</h2>
        <p className="mt-1 text-stone-500">Every week is saved. The trend line fills in after your second week.</p>
      </section>
    );
  }
  const tip = hover ? weeks.find((w) => w.week_start === hover) : null;

  return (
    <section className="card p-4" aria-label="Trend">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Trend</h2>
        <div className="flex rounded-lg bg-stone-100 p-0.5 text-sm dark:bg-stone-800" role="tablist">
          {(Object.keys(MEASURES) as Measure[]).map((k) => (
            <button
              key={k}
              role="tab"
              aria-selected={measure === k}
              className={`min-h-11 rounded-md px-3 ${measure === k ? "bg-white font-semibold shadow-sm dark:bg-stone-950" : "text-stone-500"}`}
              onClick={() => setMeasure(k)}
            >
              {MEASURES[k].label}
            </button>
          ))}
        </div>
      </div>
      <div className="relative">
        <div className="h-5 text-sm text-stone-600 dark:text-stone-400" aria-live="polite">
          {tip
            ? `Week of ${md(tip.week_start)}: ${M.fmt(M.get(tip.metrics))}${measure === "done" ? ` of ${tip.metrics.tasks_planned} planned` : ""}`
            : ""}
        </div>
        <div ref={scroller} className="overflow-x-auto">
          <div
            className="flex h-36 items-end gap-0.5"
            style={{ minWidth: weeks.length * 40 }}
            role="img"
            aria-label={`${M.label} per week`}
          >
            {weeks.map((w, i) => {
              const v = vals[i];
              const on = w.week_start === selected;
              return (
                <button
                  key={w.week_start}
                  className="group flex h-full min-w-10 flex-1 flex-col items-center justify-end gap-1"
                  onClick={() => onPick(w.week_start)}
                  onPointerEnter={() => setHover(w.week_start)}
                  onPointerLeave={() => setHover(null)}
                  onFocus={() => setHover(w.week_start)}
                  onBlur={() => setHover(null)}
                  aria-label={`Week of ${md(w.week_start)}: ${M.fmt(v)}`}
                  aria-pressed={on}
                >
                  <div className="flex w-full max-w-8 flex-1 items-end pt-5">
                    <div
                      className={`relative w-full rounded-t ${on ? "bg-stone-800 dark:bg-stone-100" : "bg-stone-400 group-hover:bg-stone-600 dark:bg-stone-500 dark:group-hover:bg-stone-300"}`}
                      style={{ height: `${Math.max(v > 0 ? 3 : 0, (v / max) * 100)}%` }}
                    >
                      <span className={`tnum absolute inset-x-0 -top-5 text-center text-xs ${on ? "font-bold" : "text-stone-500"}`}>
                        {on || hover === w.week_start ? M.fmt(v) : ""}
                      </span>
                    </div>
                  </div>
                  <span className={`text-xs ${on ? "font-bold" : "text-stone-500"}`}>{md(w.week_start)}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
      {/* Table view of the same numbers */}
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-stone-500">All weeks</summary>
        <table className="tnum mt-2 w-full text-left">
          <thead className="text-stone-500">
            <tr>
              <th className="py-1 font-medium">Week</th>
              <th className="py-1 font-medium">Done</th>
              <th className="py-1 font-medium">Top 3</th>
              <th className="py-1 font-medium">Planned</th>
            </tr>
          </thead>
          <tbody>
            {[...weeks].reverse().map((w) => (
              <tr key={w.week_start} className="border-t border-stone-100 dark:border-stone-800">
                <td className="py-1.5">
                  <button
                    className="min-h-11 underline-offset-2 hover:underline"
                    aria-label={`Open the week of ${md(w.week_start)}`}
                    onClick={() => onPick(w.week_start)}
                  >
                    {md(w.week_start)}
                  </button>
                </td>
                <td>
                  {w.metrics.tasks_done}/{w.metrics.tasks_planned}
                </td>
                <td>
                  {pct(w.metrics.top3_done, w.metrics.top3_set) ?? "–"}
                  {pct(w.metrics.top3_done, w.metrics.top3_set) !== null && "%"}
                </td>
                <td>{w.metrics.days_planned}/7</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
