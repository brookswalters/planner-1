"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useData } from "@/components/DataProvider";
import { AREA_META } from "@/lib/areas";
import type { Habit, HabitCheck } from "@/lib/habits";
import { addMonths, money, monthOf, num, type Budget, type Recurring, type Txn } from "@/lib/money";
import { budgetIdeas, habitReview, idleProjects, oldSomeday, resetYear, staleTasks, yearlyCosts, type ResetProject, type ResetTask } from "@/lib/new-year";
import { supabaseBrowser } from "@/lib/supabase/client";
import { allRows } from "@/lib/supabase/pages";
import { addDays, ctDateOf, prettyDate } from "@/lib/time";
import type { Area } from "@/lib/types";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export const doneKey = (uid: string) => `lifehub:reset-done:${uid}`;

type Loaded = {
  tasks: ResetTask[];
  projects: ResetProject[];
  money: { recurring: Recurring[]; budgets: Budget[]; txns: Txn[] } | null;
  habits: Habit[];
  checks: HabitCheck[];
};
type StepId = "tasks" | "someday" | "projects" | "bills" | "budgets" | "habits" | "done";

const TITLES: Record<StepId, string> = {
  tasks: "Tasks that keep slipping",
  someday: "Someday, parked a while",
  projects: "Projects with nothing open",
  bills: "Bills & subscriptions",
  budgets: "Budgets",
  habits: "Habits",
  done: "All set",
};

function Row({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2" aria-label={title}>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{title}</span>
        {sub && <span className="block truncate text-xs text-stone-500">{sub}</span>}
      </span>
      <span className="flex shrink-0 gap-1">{children}</span>
    </li>
  );
}
const Btn = ({ onClick, children, primary }: { onClick: () => void; children: React.ReactNode; primary?: boolean }) => (
  <button className={`${primary ? "btn-outline" : "btn-ghost"} min-h-9 px-3 py-1 text-sm`} onClick={onClick}>
    {children}
  </button>
);

/** A short, step-by-step clean-up before a new year. Every step can be skipped; nothing is sent to Claude. */
export function ResetView() {
  const { userId, today, refresh } = useData();
  const year = resetYear(today);
  const [d, setD] = useState<Loaded | null>(null);
  const [handled, setHandled] = useState<Set<string>>(new Set()); // ids you've acted on (kept, moved, dropped...)
  const [counts, setCounts] = useState({ dropped: 0, moved: 0, archived: 0, cancelled: 0, budgets: 0, paused: 0 });
  const [step, setStep] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!userId) return;
    let live = true;
    const t = setTimeout(async () => {
      const sb = supabaseBrowser();
      const since = addMonths(monthOf(today), -13) + "-01";
      const [tasks, projects, ms, habits, checks] = await Promise.all([
        allRows<ResetTask>((a, b) => sb.from("tasks").select("*").in("status", ["todo", "doing"]).order("created_at").range(a, b)),
        sb.from("ba_projects").select("id, name, active, notion_page_id").then((r) => (r.data ?? []) as ResetProject[]),
        sb.from("money_settings").select("set_up_at").maybeSingle().then((r) => !!r.data?.set_up_at),
        sb.from("habits").select("*").then((r) => (r.data ?? []) as Habit[]),
        allRows<HabitCheck>((a, b) => sb.from("habit_checks").select("habit_id, day, count").gte("day", addDays(today, -89)).order("day").range(a, b)),
      ]);
      let money: Loaded["money"] = null;
      if (ms) {
        const [recurring, budgets, txns] = await Promise.all([
          sb.from("money_recurring").select("*").eq("active", true).then((r) => ((r.data ?? []) as Recurring[]).map((x) => ({ ...x, amount: num(x.amount), share: x.share == null ? null : num(x.share) }))),
          sb.from("budgets").select("*").then((r) => ((r.data ?? []) as Budget[]).map((x) => ({ ...x, monthly: num(x.monthly) }))),
          allRows<Txn>((a, b) => sb.from("transactions").select("posted_on, description, category, amount, account").gte("posted_on", since).order("posted_on").range(a, b)),
        ]);
        money = { recurring, budgets, txns: txns.map((x) => ({ ...x, amount: num(x.amount) })) };
      }
      if (live) setD({ tasks, projects, money, habits, checks });
    }, 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [userId, today]);

  const lists = useMemo(() => {
    if (!d) return null;
    return {
      tasks: staleTasks(d.tasks, today),
      someday: oldSomeday(d.tasks, today),
      projects: idleProjects(d.projects, d.tasks),
      bills: d.money ? yearlyCosts(d.money.recurring) : [],
      budgets: d.money ? budgetIdeas(d.money.txns, d.money.budgets, today) : [],
      habits: habitReview(d.habits, d.checks, today),
    };
  }, [d, today]);

  // Only steps with something in them (Money steps only once Money is set up), then Done.
  const steps = useMemo<StepId[]>(() => {
    if (!lists) return [];
    const s: StepId[] = [];
    if (lists.tasks.length) s.push("tasks");
    if (lists.someday.length) s.push("someday");
    if (lists.projects.here.length || lists.projects.notion.length) s.push("projects");
    if (lists.bills.length) s.push("bills");
    if (lists.budgets.length) s.push("budgets");
    if (lists.habits.length) s.push("habits");
    return [...s, "done"];
  }, [lists]);

  const act = useCallback(
    async (id: string, run: () => PromiseLike<{ error: { message: string } | null }>, tally?: keyof typeof counts) => {
      const { error } = await run();
      if (error) return setErr(`Couldn't save: ${error.message}`);
      setErr(null);
      setHandled((h) => new Set(h).add(id));
      if (tally) setCounts((c) => ({ ...c, [tally]: c[tally] + 1 }));
    },
    [],
  );
  const keep = (id: string) => setHandled((h) => new Set(h).add(id));
  const sb = supabaseBrowser();
  const dropTask = (t: ResetTask) => act(t.id, () => sb.from("tasks").update({ status: "dropped" }).eq("id", t.id), "dropped");
  const toSomeday = (t: ResetTask) => act(t.id, () => sb.from("tasks").update({ plan_date: null, start_at: null, rollover_count: 0 }).eq("id", t.id), "moved");
  const toToday = (t: ResetTask) => act(t.id, () => sb.from("tasks").update({ plan_date: today }).eq("id", t.id), "moved");
  const dropAll = async (ts: ResetTask[]) => {
    const ids = ts.filter((t) => !handled.has(t.id)).map((t) => t.id);
    const { error } = await sb.from("tasks").update({ status: "dropped" }).in("id", ids);
    if (error) return setErr(`Couldn't save: ${error.message}`);
    setHandled((h) => new Set([...h, ...ids]));
    setCounts((c) => ({ ...c, dropped: c.dropped + ids.length }));
  };

  if (!d || !lists) return <p className="p-4 text-stone-500">Getting things ready…</p>;
  const id = steps[Math.min(step, steps.length - 1)];
  const isLast = id === "done";
  const go = (n: number) => {
    const next = Math.max(0, Math.min(steps.length - 1, n));
    setStep(next);
    if (steps[next] === "done" && userId) {
      localStorage.setItem(doneKey(userId), String(year));
      void refresh();
    }
    window.scrollTo({ top: 0 });
  };
  const left = <T extends { id: string }>(xs: T[]) => xs.filter((x) => !handled.has(x.id));

  const saveBudgets = async () => {
    const rows = Object.entries(drafts)
      .filter(([, v]) => v.trim() !== "" && Number(v) > 0)
      .map(([category, v]) => ({ category, monthly: Math.round(Number(v) * 100) / 100 }));
    if (!rows.length) return go(step + 1);
    const { error } = await sb.from("budgets").upsert(rows, { onConflict: "user_id,category" });
    if (error) return setErr(`Couldn't save: ${error.message}`);
    setCounts((c) => ({ ...c, budgets: c.budgets + rows.length }));
    setDrafts({});
    go(step + 1);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <header>
        <p className="text-sm text-stone-500">
          {isLast ? "New-year reset" : `Step ${step + 1} of ${steps.length - 1}`} · {year}
        </p>
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{TITLES[id]}</h1>
        {!isLast && (
          <div className="mt-2 flex gap-1" aria-hidden>
            {steps.slice(0, -1).map((s, i) => (
              <span key={s} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-emerald-600" : "bg-stone-200 dark:bg-stone-800"}`} />
            ))}
          </div>
        )}
      </header>
      {err && (
        <p className="text-sm text-red-700 dark:text-red-400" role="alert">
          {err}
        </p>
      )}

      <section className="card p-4" aria-label={TITLES[id]}>
        {id === "tasks" && (
          <>
            <p className="text-sm text-stone-500">Planned tasks that moved 3+ times or have been around 60+ days. Keep them, park them in Someday, or let them go.</p>
            {left(lists.tasks).length ? (
              <ul className="mt-2 divide-y divide-stone-100 dark:divide-stone-800">
                {left(lists.tasks).map((t) => (
                  <Row key={t.id} title={t.title} sub={`${AREA_META[t.area as Area]?.label ?? t.area} · ${(t.rollover_count ?? 0) >= 3 ? `moved ${t.rollover_count} times` : t.created_at ? `added ${prettyDate(ctDateOf(t.created_at), today)}` : "planned a while"}`}>
                    <Btn onClick={() => keep(t.id)}>Keep</Btn>
                    <Btn onClick={() => toSomeday(t)}>Someday</Btn>
                    <Btn onClick={() => dropTask(t)} primary>
                      Drop
                    </Btn>
                  </Row>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm">All sorted.</p>
            )}
            {left(lists.tasks).length > 1 && (
              <button className="btn-ghost mt-2 text-sm text-red-700 dark:text-red-400" onClick={() => dropAll(lists.tasks)}>
                Drop all {left(lists.tasks).length}
              </button>
            )}
          </>
        )}

        {id === "someday" && (
          <>
            <p className="text-sm text-stone-500">Parked 90+ days ago. Bring one back to Today, keep it parked, or let it go.</p>
            {left(lists.someday).length ? (
              <ul className="mt-2 divide-y divide-stone-100 dark:divide-stone-800">
                {left(lists.someday).map((t) => (
                  <Row key={t.id} title={t.title} sub={`${AREA_META[t.area as Area]?.label ?? t.area} · parked ${t.created_at ? prettyDate(ctDateOf(t.created_at), today) : "a while ago"}`}>
                    <Btn onClick={() => keep(t.id)}>Keep</Btn>
                    <Btn onClick={() => toToday(t)}>Today</Btn>
                    <Btn onClick={() => dropTask(t)} primary>
                      Drop
                    </Btn>
                  </Row>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm">All sorted.</p>
            )}
            {left(lists.someday).length > 1 && (
              <button className="btn-ghost mt-2 text-sm text-red-700 dark:text-red-400" onClick={() => dropAll(lists.someday)}>
                Drop all {left(lists.someday).length}
              </button>
            )}
          </>
        )}

        {id === "projects" && (
          <>
            <p className="text-sm text-stone-500">Active projects with no open tasks. Archive the ones that are finished.</p>
            {left(lists.projects.here).length > 0 && (
              <ul className="mt-2 divide-y divide-stone-100 dark:divide-stone-800">
                {left(lists.projects.here).map((p) => (
                  <Row key={p.id} title={p.name}>
                    <Btn onClick={() => keep(p.id)}>Keep</Btn>
                    <Btn onClick={() => act(p.id, () => sb.from("ba_projects").update({ active: false }).eq("id", p.id), "archived")} primary>
                      Archive
                    </Btn>
                  </Row>
                ))}
              </ul>
            )}
            {lists.projects.notion.length > 0 && (
              <p className="mt-2 text-sm">
                From Notion, nothing open: {lists.projects.notion.map((p) => p.name).join(", ")}. Mark the finished ones done in Notion; the next sync archives them here.
              </p>
            )}
            {!left(lists.projects.here).length && !lists.projects.notion.length && <p className="mt-2 text-sm">All sorted.</p>}
          </>
        )}

        {id === "bills" && (
          <>
            <p className="text-sm text-stone-500">
              What each costs a year: {money(lists.bills.reduce((s, b) => s + b.perYear, 0), { cents: false })} in all. Cancelled one? Mark it so it leaves the forecast.
            </p>
            <ul className="mt-2 divide-y divide-stone-100 dark:divide-stone-800">
              {lists.bills
                .filter((b) => !handled.has(b.bill.id))
                .map((b) => (
                  <Row key={b.bill.id} title={b.bill.name} sub={`${money(b.perYear, { cents: false })} a year`}>
                    <Btn onClick={() => keep(b.bill.id)}>Keep</Btn>
                    <Btn onClick={() => act(b.bill.id, () => sb.from("money_recurring").update({ active: false, end_on: today }).eq("id", b.bill.id), "cancelled")} primary>
                      Cancelled
                    </Btn>
                  </Row>
                ))}
            </ul>
            {lists.bills.every((b) => handled.has(b.bill.id)) && <p className="mt-2 text-sm">All sorted.</p>}
            <p className="mt-2 text-xs text-stone-500">This only updates Life Hub. Cancel with the company too.</p>
          </>
        )}

        {id === "budgets" && (
          <>
            <p className="text-sm text-stone-500">Your average a month over the last 12 months, next to your budget. Type a new amount, or tap the suggestion.</p>
            <ul className="mt-2 divide-y divide-stone-100 dark:divide-stone-800">
              {lists.budgets.map((b) => (
                <li key={b.category} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2" aria-label={b.category}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{b.category}</span>
                    <span className="block text-xs text-stone-500">
                      Avg {money(b.avg, { cents: false })}/mo{b.current != null ? ` · budget ${money(b.current, { cents: false })}` : ""}
                    </span>
                  </span>
                  <button className="btn-ghost min-h-9 px-2 py-1 text-sm" onClick={() => setDrafts((x) => ({ ...x, [b.category]: String(b.suggest) }))}>
                    Use {money(b.suggest, { cents: false })}
                  </button>
                  <input
                    className="input w-24! py-1.5!"
                    inputMode="decimal"
                    aria-label={`${b.category} budget`}
                    placeholder={b.current != null ? String(b.current) : "None"}
                    value={drafts[b.category] ?? ""}
                    onChange={(e) => setDrafts((x) => ({ ...x, [b.category]: e.target.value }))}
                  />
                </li>
              ))}
            </ul>
          </>
        )}

        {id === "habits" && (
          <>
            <p className="text-sm text-stone-500">How often you kept each one over the last 90 days. Pause the ones that aren&apos;t working; you can turn them back on any time.</p>
            <ul className="mt-2 divide-y divide-stone-100 dark:divide-stone-800">
              {lists.habits
                .filter((h) => !handled.has(h.habit.id))
                .map((h) => (
                  <Row key={h.habit.id} title={`${h.habit.emoji ? h.habit.emoji + " " : ""}${h.habit.name}`} sub={h.pct == null ? "Not due in the last 90 days" : `${h.pct}% of days`}>
                    <Btn onClick={() => keep(h.habit.id)}>Keep</Btn>
                    <Btn onClick={() => act(h.habit.id, () => sb.from("habits").update({ active: false }).eq("id", h.habit.id), "paused")} primary>
                      Pause
                    </Btn>
                  </Row>
                ))}
            </ul>
            {lists.habits.every((h) => handled.has(h.habit.id)) && <p className="mt-2 text-sm">All sorted.</p>}
            <Link href="/habits" className="mt-2 inline-block text-sm font-medium text-emerald-700 dark:text-emerald-400">
              Start a new habit →
            </Link>
          </>
        )}

        {id === "done" && (
          <div className="space-y-2" role="status">
            <p className="text-lg font-semibold">You&apos;re set for {year}. 🎉</p>
            <ul className="text-sm text-stone-600 dark:text-stone-400">
              {counts.dropped > 0 && <li>{plural(counts.dropped, "task")} let go</li>}
              {counts.moved > 0 && <li>{plural(counts.moved, "task")} moved</li>}
              {counts.archived > 0 && <li>{plural(counts.archived, "project")} archived</li>}
              {counts.cancelled > 0 && <li>{plural(counts.cancelled, "bill")} marked cancelled</li>}
              {counts.budgets > 0 && <li>{plural(counts.budgets, "budget")} set</li>}
              {counts.paused > 0 && <li>{plural(counts.paused, "habit")} paused</li>}
              {Object.values(counts).every((n) => n === 0) && <li>Nothing needed changing.</li>}
            </ul>
            <div className="flex flex-wrap gap-2 pt-1">
              <Link className="btn-primary" href="/today">
                Back to Today
              </Link>
              <Link className="btn-outline" href="/recap?view=year">
                See your year in review
              </Link>
            </div>
          </div>
        )}
      </section>

      {!isLast && (
        <div className="flex items-center justify-between gap-2">
          <button className="btn-ghost" onClick={() => go(step - 1)} disabled={step === 0}>
            Back
          </button>
          {id === "budgets" ? (
            <button className="btn-primary" onClick={saveBudgets}>
              {Object.values(drafts).some((v) => v.trim()) ? "Save and continue" : "Next"}
            </button>
          ) : (
            <button className="btn-primary" onClick={() => go(step + 1)}>
              Next
            </button>
          )}
        </div>
      )}
      <p className="text-xs text-stone-500">Worked out on this device. Nothing here is sent to Claude. Goals aren&apos;t part of the reset; review them on the Goals screen.</p>
    </div>
  );
}
