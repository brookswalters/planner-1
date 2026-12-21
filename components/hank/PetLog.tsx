"use client";
// Pets page: the barking log (patterns, training plans and calm wins) and toys & treats
// (what you got, how it went, buy again, spending and a monthly amount). Owner-only; never sent to Claude.
import { useCallback, useEffect, useMemo, useState } from "react";
import { money, shortDay, type Txn } from "@/lib/money";
import { mondayOf } from "@/lib/meals";
import {
  barkPatterns,
  buyAgainDue,
  ctParts,
  KINDS,
  lasted,
  LEVELS,
  PARTS,
  patternLine,
  petSpending,
  planEffect,
  stuffSpent,
  toyLongevity,
  triggerChoices,
  VERDICTS,
  type Bark,
  type BarkPlan,
  type Stuff,
  type StuffKind,
  type Verdict,
} from "@/lib/pet-log";
import type { useHank } from "./useHank";

type H = ReturnType<typeof useHank>;
const cents = (n: number) => money(n, { cents: true });
const H2 = ({ children }: { children: React.ReactNode }) => <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{children}</h2>;
const chip = (on: boolean) =>
  `min-h-10 rounded-full border px-3 text-sm ${on ? "border-stone-900 bg-stone-900 text-white dark:border-white dark:bg-white dark:text-stone-900" : "border-stone-300 dark:border-stone-700"}`;

type Log = {
  loaded: boolean;
  barks: Bark[];
  plans: BarkPlan[];
  stuff: Stuff[];
  budget: number | null;
  txns: Txn[];
};

function usePetLog(h: H) {
  const pet = h.pet!;
  const [d, setD] = useState<Log>({
    loaded: false,
    barks: [],
    plans: [],
    stuff: [],
    budget: null,
    txns: [],
  });
  const load = useCallback(async () => {
    const sb = h.supabase;
    const since = new Date(Date.now() - 200 * 864e5).toISOString();
    const yearAgo = `${Number(h.today.slice(0, 4)) - 1}${h.today.slice(4, 7)}-01`;
    const [b, p, s, pb, t] = await Promise.all([
      sb
        .from("pet_barks")
        .select("id, pet_id, at, trigger, level, calm, note")
        .eq("pet_id", pet.id)
        .gte("at", since)
        .order("at", { ascending: false })
        .limit(2000),
      sb.from("pet_bark_plans").select("*").eq("pet_id", pet.id).order("started_on", { ascending: false }),
      sb.from("pet_stuff").select("*").eq("pet_id", pet.id).order("got_on", { ascending: false }).order("created_at", { ascending: false }),
      sb.from("pets").select("stuff_budget").eq("id", pet.id).maybeSingle(),
      h.moneyOn
        ? sb.from("transactions").select("posted_on, description, amount, category, account").lt("amount", 0).gte("posted_on", yearAgo).limit(5000)
        : Promise.resolve({ data: [] }),
    ]);
    setD({
      loaded: true,
      barks: (b.data ?? []) as Bark[],
      plans: (p.data ?? []) as BarkPlan[],
      stuff: ((s.data ?? []) as Stuff[]).map((x) => ({
        ...x,
        cost: x.cost == null ? null : Number(x.cost),
      })),
      budget: pb.data?.stuff_budget == null ? null : Number(pb.data.stuff_budget),
      txns: ((t.data ?? []) as Txn[]).map((x) => ({
        ...x,
        amount: Number(x.amount),
      })),
    });
  }, [h.supabase, h.today, h.moneyOn, pet.id]);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);
  return { ...d, reload: load };
}

export function PetLog({ h, onError }: { h: H; onError: (e: string | null) => void }) {
  const log = usePetLog(h);
  if (!log.loaded || !h.pet) return null;
  return (
    <>
      {h.pet.species === "dog" && <Barking h={h} log={log} onError={onError} />}
      <ToysTreats h={h} log={log} onError={onError} />
    </>
  );
}

type L = ReturnType<typeof usePetLog>;
type P = { h: H; log: L; onError: (e: string | null) => void };

// ---- Barking ---------------------------------------------------------------------------------------

function Barking({ h, log, onError }: P) {
  const pet = h.pet!;
  const choices = triggerChoices(log.barks);
  const [trigger, setTrigger] = useState<string | null>(null);
  const [own, setOwn] = useState("");
  const [level, setLevel] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [when, setWhen] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const p = useMemo(() => barkPatterns(log.barks, h.today), [log.barks, h.today]);
  const line = patternLine(p);
  const max = Math.max(1, ...p.weeks.map((w) => w.episodes));

  const save = async (calm: boolean) => {
    const t = (own.trim() || trigger || "").slice(0, 40);
    if (!t) return setMsg("Pick what set it off.");
    const { error } = await h.supabase.from("pet_barks").insert({
      pet_id: pet.id,
      user_id: h.userId,
      trigger: t,
      level: calm ? null : level,
      calm,
      note: note.trim() || null,
      ...(when ? { at: new Date(when).toISOString() } : {}),
    });
    onError(error?.message ?? null);
    if (error) return;
    setMsg(calm ? "Calm win logged 🌟" : "Logged.");
    setTrigger(null);
    setOwn("");
    setLevel(null);
    setNote("");
    setWhen("");
    void log.reload();
  };
  const remove = async (id: string) => {
    await h.supabase.from("pet_barks").delete().eq("id", id);
    void log.reload();
  };

  return (
    <section className="card space-y-4 p-4" aria-label="Barking">
      <div className="flex items-baseline justify-between gap-2">
        <H2>Barking</H2>
        <span className="text-sm text-stone-500">last 4 weeks</span>
      </div>

      <div className="space-y-2" role="group" aria-label="Log barking">
        <p className="text-sm font-medium">What set {pet.name} off?</p>
        <div className="flex flex-wrap gap-2">
          {choices.map((c) => (
            <button
              key={c}
              className={chip(trigger === c && !own)}
              aria-pressed={trigger === c && !own}
              onClick={() => (setTrigger(c), setOwn(""), setMsg(null))}
            >
              {c}
            </button>
          ))}
          <input
            className="input w-40!"
            placeholder="Something else"
            value={own}
            onChange={(e) => setOwn(e.target.value)}
            aria-label="Other trigger"
            maxLength={40}
          />
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="How bad">
          {LEVELS.map((l) => (
            <button key={l.v} className={chip(level === l.v)} aria-pressed={level === l.v} onClick={() => setLevel(level === l.v ? null : l.v)}>
              {l.label}
            </button>
          ))}
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer text-stone-500">Add a note or an earlier time</summary>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <input
              className="input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Note (what happened, what you tried)"
              aria-label="Bark note"
              maxLength={500}
            />
            <input type="datetime-local" className="input" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="When (default now)" />
          </div>
        </details>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-primary" onClick={() => void save(false)}>
            Log barking
          </button>
          <button className="btn-outline" onClick={() => void save(true)} title="Stayed calm when he'd usually bark">
            🌟 Calm win
          </button>
          {msg && (
            <span className="text-sm text-stone-500" role="status">
              {msg}
            </span>
          )}
        </div>
      </div>

      {p.total + p.wins > 0 && (
        <div className="space-y-3 border-t border-stone-200 pt-3 dark:border-stone-800">
          <p>
            <b className="tnum">{p.total}</b> episode{p.total === 1 ? "" : "s"}
            {p.bad ? <span className="text-stone-500"> ({p.bad} rough)</span> : null} · <b className="tnum">{p.wins}</b> calm win{p.wins === 1 ? "" : "s"}
            {line && <span className="block text-sm text-stone-600 dark:text-stone-400">{line}</span>}
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Bars title="By trigger" rows={p.byTrigger} total={p.total} />
            <Bars title="By time of day" rows={p.byPart.map(([k, v]) => [PARTS.find((x) => x.id === k)!.label, v] as [string, number])} total={p.total} />
          </div>
          <div>
            <p className="mb-1 text-sm text-stone-500">Episodes a week (last 8 weeks)</p>
            <ol className="flex h-16 items-end gap-1" aria-label="Episodes a week, oldest first">
              {p.weeks.map((w) => (
                <li
                  key={w.start}
                  className="flex flex-1 flex-col items-center gap-0.5"
                  aria-label={`Week of ${shortDay(w.start)}: ${w.episodes} episodes, ${w.wins} calm wins`}
                >
                  <span className="tnum text-[10px] text-stone-500">{w.episodes || ""}</span>
                  <span
                    className="w-full rounded-t bg-amber-500"
                    style={{
                      height: `${Math.max(2, (w.episodes / max) * 40)}px`,
                    }}
                  />
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}

      <Plans h={h} log={log} onError={onError} />

      {log.barks.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm text-stone-500">Recent ({Math.min(15, log.barks.length)})</summary>
          <ul className="mt-2 divide-y divide-stone-100 text-sm dark:divide-stone-800">
            {log.barks.slice(0, 15).map((b) => {
              const { day, hour } = ctParts(b.at);
              return (
                <li key={b.id} className="flex items-center gap-2 py-1.5">
                  <span className="w-24 shrink-0 text-stone-500">
                    {shortDay(day)} {((hour + 11) % 12) + 1}
                    {hour < 12 ? "a" : "p"}
                  </span>
                  <span className="min-w-0 flex-1">
                    {b.calm ? "🌟 " : ""}
                    {b.trigger}
                    {b.level ? <span className="text-stone-500"> · {LEVELS.find((l) => l.v === b.level)?.label.toLowerCase()}</span> : null}
                    {b.note ? <span className="block text-stone-500">{b.note}</span> : null}
                  </span>
                  <button
                    className="flex h-9 w-9 items-center justify-center rounded-full text-stone-400"
                    aria-label={`Delete ${b.trigger} on ${shortDay(day)}`}
                    onClick={() => void remove(b.id)}
                  >
                    ✕
                  </button>
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </section>
  );
}

function Bars({ title, rows, total }: { title: string; rows: [string, number][]; total: number }) {
  if (!rows.length) return null;
  return (
    <div>
      <p className="mb-1 text-sm text-stone-500">{title}</p>
      <ul className="space-y-1 text-sm" aria-label={title}>
        {rows.slice(0, 5).map(([k, v]) => (
          <li key={k} className="flex items-center gap-2">
            <span className="w-32 shrink-0 truncate">{k}</span>
            <span className="h-2 flex-1 overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800">
              <span className="block h-full rounded-full bg-amber-500" style={{ width: `${(v / total) * 100}%` }} />
            </span>
            <span className="tnum w-6 text-right text-stone-500">{v}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Plans({ h, log, onError }: P) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [start, setStart] = useState(h.today);
  const [note, setNote] = useState("");
  const add = async () => {
    if (!name.trim()) return;
    const { error } = await h.supabase.from("pet_bark_plans").insert({
      pet_id: h.pet!.id,
      user_id: h.userId,
      name: name.trim().slice(0, 80),
      started_on: start,
      note: note.trim() || null,
    });
    onError(error?.message ?? null);
    if (error) return;
    setAdding(false);
    setName("");
    setNote("");
    void log.reload();
  };
  const end = async (id: string, on: string | null) => {
    await h.supabase.from("pet_bark_plans").update({ ended_on: on }).eq("id", id);
    void log.reload();
  };
  return (
    <div className="space-y-2 border-t border-stone-200 pt-3 dark:border-stone-800" role="group" aria-label="Training plans">
      <p className="font-medium">Training plans</p>
      {log.plans.length === 0 && !adding && (
        <p className="text-sm text-stone-500">
          Add what you&apos;re trying (a “quiet” cue, blocking the window, treats at the doorbell) to see if barking drops after you start.
        </p>
      )}
      <ul className="space-y-2">
        {log.plans.map((pl) => {
          const e = planEffect(pl, log.barks, h.today);
          return (
            <li key={pl.id} className="rounded-lg bg-stone-50 p-2 text-sm dark:bg-stone-900">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium">{pl.name}</span>
                {pl.ended_on ? (
                  <button className="btn-ghost py-0! text-xs" onClick={() => void end(pl.id, null)}>
                    Restart
                  </button>
                ) : (
                  <button className="btn-ghost py-0! text-xs" onClick={() => void end(pl.id, h.today)}>
                    End plan
                  </button>
                )}
              </div>
              <p className="text-stone-600 dark:text-stone-400">
                {shortDay(pl.started_on)}
                {pl.ended_on ? `–${shortDay(pl.ended_on)}` : " on"} ({e.ranDays} day{e.ranDays === 1 ? "" : "s"})
                {e.change === null ? (
                  e.ranDays < 7 ? (
                    " · give it a week"
                  ) : (
                    " · no barking logged in the 3 weeks before, so nothing to compare"
                  )
                ) : (
                  <>
                    {" "}
                    ·{" "}
                    <b className={e.change < 0 ? "text-emerald-700 dark:text-emerald-400" : e.change > 0 ? "text-red-700 dark:text-red-400" : ""}>
                      {e.change < 0 ? `down ${-e.change}%` : e.change > 0 ? `up ${e.change}%` : "no change"}
                    </b>{" "}
                    ({e.sinceWk} a week vs {e.beforeWk} before)
                  </>
                )}
                {e.wins ? ` · ${e.wins} calm win${e.wins === 1 ? "" : "s"}` : ""}
              </p>
              {pl.note && <p className="text-stone-500">{pl.note}</p>}
            </li>
          );
        })}
      </ul>
      {adding ? (
        <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. “Place” when the doorbell rings"
            aria-label="Plan name"
            maxLength={80}
          />
          <input type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} aria-label="Started" />
          <input
            className="input sm:col-span-2"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="How it works (optional)"
            aria-label="Plan note"
            maxLength={500}
          />
          <div className="flex gap-2 sm:col-span-2">
            <button className="btn-primary" onClick={() => void add()}>
              Save plan
            </button>
            <button className="btn-ghost" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button className="btn-ghost text-sm" onClick={() => setAdding(true)}>
          + Add a training plan
        </button>
      )}
    </div>
  );
}

// ---- Toys & treats ---------------------------------------------------------------------------------

function ToysTreats({ h, log, onError }: P) {
  const pet = h.pet!;
  const ym = h.today.slice(0, 7);
  const spent = stuffSpent(log.stuff, ym);
  const due = buyAgainDue(log.stuff, h.today);
  const lasting = toyLongevity(log.stuff);
  const fromMoney = h.moneyOn ? petSpending(log.txns, pet.money_category ?? null, h.today) : null;
  const [adding, setAdding] = useState<Partial<Stuff> | null>(null);
  const [budgetEdit, setBudgetEdit] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [listed, setListed] = useState<Set<string>>(new Set());

  const update = async (id: string, patch: Partial<Stuff>) => {
    const { error } = await h.supabase.from("pet_stuff").update(patch).eq("id", id);
    onError(error?.message ?? null);
    void log.reload();
  };
  const saveBudget = async () => {
    const v = budgetEdit?.replace(/[$,\s]/g, "") ?? "";
    const { error } = await h.supabase
      .from("pets")
      .update({ stuff_budget: v ? Number(v) : null })
      .eq("id", pet.id);
    onError(error?.message ?? null);
    setBudgetEdit(null);
    void log.reload();
  };
  const toGroceries = async (name: string) => {
    const { error } = await h.supabase.from("grocery_items").insert({
      user_id: h.userId,
      name: name.slice(0, 200),
      aisle: "Pets",
      week_of: mondayOf(h.today),
    });
    onError(error?.message ?? null);
    if (!error) {
      setListed((l) => new Set(l).add(name));
      setMsg(`${name} is on your grocery list.`);
    }
  };
  const list = all ? log.stuff : log.stuff.slice(0, 8);
  const pct = log.budget ? Math.min(100, Math.round((spent.budgeted / log.budget) * 100)) : null;

  return (
    <section className="card space-y-4 p-4" aria-label="Toys and treats">
      <div className="flex items-baseline justify-between gap-2">
        <H2>Toys &amp; treats</H2>
        <button className="btn-primary" onClick={() => setAdding({ kind: "toy", got_on: h.today })}>
          + Add
        </button>
      </div>

      <div>
        <p>
          <b className="tnum">{cents(spent.budgeted)}</b>
          {log.budget != null && (
            <>
              {" "}
              of <span className="tnum">{cents(log.budget)}</span>
            </>
          )}{" "}
          on toys, treats and chews this month
          {spent.all > spent.budgeted && <span className="text-sm text-stone-500"> ({cents(spent.all)} with food and gear)</span>}
        </p>
        {pct !== null && (
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800" role="img" aria-label={`${pct}% of the monthly amount`}>
            <div className={`h-full rounded-full ${spent.budgeted > log.budget! ? "bg-red-600" : "bg-blue-600"}`} style={{ width: `${pct}%` }} />
          </div>
        )}
        {budgetEdit === null ? (
          <button className="btn-ghost mt-1 px-0! text-sm" onClick={() => setBudgetEdit(log.budget != null ? String(log.budget) : "")}>
            {log.budget != null ? "Change monthly amount" : "Set a monthly amount"}
          </button>
        ) : (
          <div className="mt-2 flex gap-2">
            <input
              className="input w-32!"
              inputMode="decimal"
              value={budgetEdit}
              onChange={(e) => setBudgetEdit(e.target.value)}
              placeholder="$ a month"
              aria-label="Monthly amount for toys and treats"
            />
            <button className="btn-outline" onClick={() => void saveBudget()}>
              Save
            </button>
          </div>
        )}
      </div>

      {due.length > 0 && (
        <div className="rounded-lg bg-amber-50 p-3 dark:bg-amber-950" role="group" aria-label="Buy again">
          <p className="font-medium">Time to restock</p>
          <ul className="mt-1 space-y-1.5 text-sm">
            {due.map((d) => (
              <li key={d.latest.id} className="space-y-1">
                <span className="block">
                  {d.latest.name} <span className="text-stone-500">· {d.why}</span>
                </span>
                <span className="flex flex-wrap gap-2">
                  {listed.has(d.latest.name) ? (
                    <span className="self-center text-sm text-emerald-700 dark:text-emerald-400">✓ On your list</span>
                  ) : (
                    <button className="btn-outline py-1! text-sm" onClick={() => void toGroceries(d.latest.name)}>
                      🛒 Add to list
                    </button>
                  )}
                  <button
                    className="btn-ghost py-1! text-sm"
                    onClick={() =>
                      setAdding({
                        name: d.latest.name,
                        kind: d.latest.kind,
                        cost: d.latest.cost,
                        store: d.latest.store,
                        buy_again: true,
                        got_on: h.today,
                      })
                    }
                  >
                    Bought more
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {msg && (
        <p className="text-sm text-stone-500" role="status">
          {msg}
        </p>
      )}

      {adding && (
        <StuffForm
          h={h}
          draft={adding}
          onDone={() => {
            setAdding(null);
            void log.reload();
          }}
          onError={onError}
        />
      )}

      {log.stuff.length === 0 && !adding ? (
        <p className="text-sm text-stone-500">
          Log what you get {pet.name}, then mark how it went. Over time you&apos;ll see which toys last and which treats are worth buying again.
        </p>
      ) : (
        <ul className="divide-y divide-stone-100 dark:divide-stone-800" aria-label="What you got">
          {list.map((s) => {
            const days = lasted(s);
            return (
              <li key={s.id} className="space-y-1 py-2">
                <div className="flex items-baseline gap-2">
                  <span aria-hidden>{KINDS.find((k) => k.id === s.kind)?.emoji}</span>
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{s.name}</span>
                    <span className="block text-sm text-stone-500">
                      {shortDay(s.got_on)}
                      {s.store ? ` · ${s.store}` : ""}
                      {days != null ? ` · lasted ${days} day${days === 1 ? "" : "s"}` : ""}
                    </span>
                  </span>
                  {s.cost != null && <span className="tnum shrink-0">{cents(s.cost)}</span>}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pl-6">
                  {VERDICTS.map((v) => (
                    <button
                      key={v.id}
                      className={`rounded-full border px-2.5 py-1 text-xs ${s.verdict === v.id ? "border-stone-900 bg-stone-900 text-white dark:border-white dark:bg-white dark:text-stone-900" : "border-stone-300 text-stone-600 dark:border-stone-700 dark:text-stone-400"}`}
                      aria-pressed={s.verdict === v.id}
                      aria-label={`${s.name}: ${v.label}`}
                      onClick={() =>
                        void update(s.id, {
                          verdict: s.verdict === v.id ? null : (v.id as Verdict),
                          ...(v.id === "destroyed" && !s.gone_on ? { gone_on: h.today } : {}),
                        })
                      }
                    >
                      {v.label}
                    </button>
                  ))}
                  {!s.gone_on ? (
                    <button
                      className="rounded-full border border-stone-300 px-2.5 py-1 text-xs text-stone-600 dark:border-stone-700 dark:text-stone-400"
                      onClick={() => void update(s.id, { gone_on: h.today })}
                      aria-label={`${s.name} is gone`}
                    >
                      Gone
                    </button>
                  ) : (
                    <button
                      className="rounded-full px-2.5 py-1 text-xs text-stone-500"
                      onClick={() => void update(s.id, { gone_on: null })}
                      aria-label={`${s.name} isn't gone`}
                    >
                      Undo gone
                    </button>
                  )}
                  <button
                    className={`rounded-full px-2.5 py-1 text-xs ${s.buy_again ? "text-amber-700 dark:text-amber-400" : "text-stone-500"}`}
                    aria-pressed={s.buy_again}
                    aria-label={`Buy ${s.name} again`}
                    onClick={() => void update(s.id, { buy_again: !s.buy_again })}
                  >
                    {s.buy_again ? "★" : "☆"} Buy again
                  </button>
                  <button className="rounded-full px-2.5 py-1 text-xs text-stone-500" onClick={() => setAdding(s)} aria-label={`Edit ${s.name}`}>
                    Edit
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {log.stuff.length > 8 && (
        <button className="btn-ghost text-sm" onClick={() => setAll(!all)}>
          {all ? "Show less" : `Show all ${log.stuff.length}`}
        </button>
      )}

      {lasting.length > 1 && (
        <p className="text-sm text-stone-600 dark:text-stone-400">
          Holds up best: <b>{lasting[0].latest.name}</b> (about {lasting[0].avgDays} days). Shortest: <b>{lasting.at(-1)!.latest.name}</b> (about{" "}
          {lasting.at(-1)!.avgDays} days).
        </p>
      )}

      {fromMoney && (
        <div className="border-t border-stone-200 pt-3 text-sm dark:border-stone-800">
          <p>
            From Money: <b className="tnum">{cents(fromMoney.month)}</b> this month, <b className="tnum">{cents(fromMoney.year)}</b> this year
          </p>
          <p className="text-stone-500">
            Pet store charges (Chewy, Petco, PetSmart…)
            {pet.money_category ? ` and your “${pet.money_category}” category` : ""}, vet included.
          </p>
          <ol className="mt-2 flex h-14 items-end gap-1" aria-label="Pet spending by month, oldest first">
            {fromMoney.months.map((m) => {
              const top = Math.max(1, ...fromMoney.months.map((x) => x.spent));
              return (
                <li key={m.month} className="flex flex-1 flex-col items-center" aria-label={`${m.month}: ${cents(m.spent)}`}>
                  <span className="w-full rounded-t bg-blue-500" style={{ height: `${Math.max(2, (m.spent / top) * 36)}px` }} />
                  <span className="text-[10px] text-stone-500">
                    {new Date(m.month + "-15").toLocaleDateString("en-US", {
                      month: "short",
                      timeZone: "UTC",
                    })}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </section>
  );
}

function StuffForm({ h, draft, onDone, onError }: { h: H; draft: Partial<Stuff>; onDone: () => void; onError: (e: string | null) => void }) {
  const [name, setName] = useState(draft.name ?? "");
  const [kind, setKind] = useState<StuffKind>(draft.kind ?? "toy");
  const [cost, setCost] = useState(draft.cost != null ? String(draft.cost) : "");
  const [store, setStore] = useState(draft.store ?? "");
  const [got, setGot] = useState(draft.got_on ?? h.today);
  const editing = !!draft.id;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const c = cost.replace(/[$,\s]/g, "");
    const row = {
      name: name.trim().slice(0, 120),
      kind,
      cost: c ? Number(c) : null,
      store: store.trim() || null,
      got_on: got || h.today,
    };
    const { error } = editing
      ? await h.supabase.from("pet_stuff").update(row).eq("id", draft.id!)
      : await h.supabase.from("pet_stuff").insert({
          ...row,
          pet_id: h.pet!.id,
          user_id: h.userId,
          buy_again: draft.buy_again ?? false,
        });
    onError(error?.message ?? null);
    if (!error) onDone();
  };
  const del = async () => {
    await h.supabase.from("pet_stuff").delete().eq("id", draft.id!);
    onDone();
  };
  return (
    <form
      onSubmit={save}
      className="grid gap-2 rounded-lg border border-stone-200 p-3 sm:grid-cols-2 dark:border-stone-800"
      aria-label={editing ? "Edit item" : "Add item"}
    >
      <input
        className="input sm:col-span-2"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="What you got (e.g. rope tug, bully sticks)"
        aria-label="Item name"
        required
        maxLength={120}
      />
      <select className="input" value={kind} onChange={(e) => setKind(e.target.value as StuffKind)} aria-label="Kind">
        {KINDS.map((k) => (
          <option key={k.id} value={k.id}>
            {k.emoji} {k.label}
          </option>
        ))}
      </select>
      <input
        className="input"
        inputMode="decimal"
        value={cost}
        onChange={(e) => setCost(e.target.value)}
        placeholder="Cost (optional)"
        aria-label="Item cost"
      />
      <input className="input" value={store} onChange={(e) => setStore(e.target.value)} placeholder="Where (optional)" aria-label="Store" maxLength={60} />
      <input type="date" className="input" value={got} onChange={(e) => setGot(e.target.value)} aria-label="Got on" />
      <div className="flex gap-2 sm:col-span-2">
        <button className="btn-primary" type="submit">
          {editing ? "Save" : "Add"}
        </button>
        <button className="btn-ghost" type="button" onClick={onDone}>
          Cancel
        </button>
        {editing && (
          <button className="btn-ghost ml-auto text-red-600" type="button" onClick={() => void del()}>
            Delete
          </button>
        )}
      </div>
    </form>
  );
}
