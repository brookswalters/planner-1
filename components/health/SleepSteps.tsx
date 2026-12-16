"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { avg, hoursMin } from "@/lib/apple-health";
import { supabaseBrowser } from "@/lib/supabase/client";
import { addDays, prettyDate } from "@/lib/time";

export type Daily = { day: string; steps: number | null; sleep_min: number | null; in_bed_min: number | null; deep_min: number | null; rem_min: number | null; resting_hr: number | null };

/** The last 28 days of sleep & steps (owner-only; never sent to Claude). */
export function useDaily(userId: string | null, today: string) {
  const [rows, setRows] = useState<Daily[] | null>(null);
  const [ready, setReady] = useState(true);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    supabaseBrowser()
      .from("health_daily")
      .select("day, steps, sleep_min, in_bed_min, deep_min, rem_min, resting_hr")
      .gte("day", addDays(today, -27))
      .order("day")
      .then(({ data, error }) => {
        if (!live) return;
        if (error && /health_daily/.test(error.message)) setReady(false);
        setRows((data as Daily[]) ?? []);
      });
    return () => {
      live = false;
    };
  }, [userId, today]);
  return { rows, ready };
}

/** One line for the Health header: "Last night 7h 12m · 8,421 steps today". */
export function dailyLine(rows: Daily[] | null, today: string): string | null {
  if (!rows?.length) return null;
  const night = rows.find((r) => r.day === today && r.sleep_min != null);
  const steps = rows.find((r) => r.day === today && r.steps != null);
  const bits = [night ? `Last night ${hoursMin(night.sleep_min!)}` : "", steps ? `${steps.steps!.toLocaleString("en-US")} steps today` : ""].filter(Boolean);
  return bits.length ? bits.join(" · ") : null;
}

type Metric = { key: "sleep_min" | "steps"; label: string; fmt: (n: number) => string; unit: string };
const SLEEP: Metric = { key: "sleep_min", label: "Sleep", fmt: hoursMin, unit: "" };
const STEPS: Metric = { key: "steps", label: "Steps", fmt: (n) => n.toLocaleString("en-US"), unit: " steps" };

export function SleepSteps({ rows, ready, today }: { rows: Daily[] | null; ready: boolean; today: string }) {
  if (!ready)
    return (
      <p className="card p-4 text-stone-600 dark:text-stone-400">
        Sleep &amp; steps needs one database update: run <code>supabase/migrations/20270112000000_health_daily.sql</code> in the Supabase SQL editor, then reload.
      </p>
    );
  if (rows === null) return <p className="text-stone-500">Loading…</p>;
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const by = new Map(rows.map((r) => [r.day, r]));
  const last7 = rows.filter((r) => r.day > addDays(today, -7));
  const prev7 = rows.filter((r) => r.day <= addDays(today, -7) && r.day > addDays(today, -14));
  const latest = [...rows].reverse();
  const lastSleep = latest.find((r) => r.sleep_min != null);
  const lastSteps = latest.find((r) => r.steps != null);
  const lastHr = latest.find((r) => r.resting_hr != null);
  const sleepAvg = avg(last7.map((r) => r.sleep_min));
  const stepsAvg = avg(last7.map((r) => r.steps));
  const hrAvg = avg(last7.map((r) => r.resting_hr));
  const trend = (a: number | null, b: number | null, fmt: (n: number) => string) =>
    a != null && b != null && a !== b ? `${a > b ? "▲" : "▼"} ${fmt(Math.abs(a - b))} vs the week before` : null;

  return (
    <div className="space-y-4">
      {rows.length === 0 ? (
        <section className="card space-y-2 p-4" aria-label="Connect sleep and steps">
          <h2 className="font-semibold">Bring in sleep &amp; steps from Apple Health</h2>
          <Setup />
        </section>
      ) : (
        <>
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label="Sleep and steps summary">
            <Tile
              label={lastSleep?.day === today ? "Last night" : lastSleep ? `Sleep, ${prettyDate(lastSleep.day, today).toLowerCase()}` : "Sleep"}
              value={lastSleep ? hoursMin(lastSleep.sleep_min!) : "—"}
              sub={[sleepAvg != null ? `7-day avg ${hoursMin(sleepAvg)}` : null, trend(sleepAvg, avg(prev7.map((r) => r.sleep_min)), hoursMin)].filter(Boolean).join(" · ")}
              extra={lastSleep && (lastSleep.deep_min != null || lastSleep.rem_min != null) ? `Deep ${hoursMin(lastSleep.deep_min ?? 0)} · REM ${hoursMin(lastSleep.rem_min ?? 0)}` : null}
            />
            <Tile
              label={lastSteps?.day === today ? "Steps today" : lastSteps ? `Steps, ${prettyDate(lastSteps.day, today).toLowerCase()}` : "Steps"}
              value={lastSteps ? lastSteps.steps!.toLocaleString("en-US") : "—"}
              sub={[stepsAvg != null ? `7-day avg ${stepsAvg.toLocaleString("en-US")}` : null, trend(stepsAvg, avg(prev7.map((r) => r.steps)), (n) => n.toLocaleString("en-US"))].filter(Boolean).join(" · ")}
            />
            <Tile label="Resting heart rate" value={lastHr ? `${lastHr.resting_hr} bpm` : "—"} sub={hrAvg != null ? `7-day avg ${hrAvg} bpm` : ""} />
          </section>
          <Bars metric={SLEEP} days={days} by={by} today={today} />
          <Bars metric={STEPS} days={days} by={by} today={today} />
          <details className="card p-4 text-sm">
            <summary className="cursor-pointer font-medium">How it gets here</summary>
            <div className="mt-2">
              <Setup />
            </div>
          </details>
        </>
      )}
    </div>
  );
}

function Tile({ label, value, sub, extra }: { label: string; value: string; sub: string; extra?: string | null }) {
  return (
    <div className="card p-4">
      <div className="text-sm text-stone-500">{label}</div>
      <div className="tnum text-2xl font-semibold">{value}</div>
      {sub && <div className="tnum text-xs text-stone-500">{sub}</div>}
      {extra && <div className="tnum text-xs text-stone-500">{extra}</div>}
    </div>
  );
}

/** Last 14 days as thin bars, one hue; hover or tap a bar for its value. A table underneath for screen readers. */
function Bars({ metric, days, by, today }: { metric: Metric; days: string[]; by: Map<string, Daily>; today: string }) {
  const [pick, setPick] = useState<number | null>(null);
  const vals = days.map((d) => by.get(d)?.[metric.key] ?? null);
  const max = Math.max(1, ...vals.map((v) => v ?? 0));
  const shown = pick ?? vals.findLastIndex((v) => v != null);
  return (
    <section className="card p-4" aria-label={`${metric.label}, last 14 days`}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{metric.label} · 14 days</h2>
        <span className="tnum text-sm text-stone-600 dark:text-stone-300" aria-live="polite">
          {shown >= 0 && vals[shown] != null ? `${prettyDate(days[shown], today)}: ${metric.fmt(vals[shown]!)}${metric.unit}` : ""}
        </span>
      </div>
      <div className="flex h-28 items-end gap-1 border-b border-stone-200 dark:border-stone-800" aria-hidden onMouseLeave={() => setPick(null)}>
        {vals.map((v, i) => (
          <button
            key={days[i]}
            tabIndex={-1}
            className="flex h-full flex-1 items-end"
            onMouseEnter={() => setPick(i)}
            onClick={() => setPick(i)}
          >
            <span
              className={`block w-full rounded-t ${i === shown ? "bg-indigo-700 dark:bg-indigo-300" : "bg-indigo-400 dark:bg-indigo-500"}`}
              style={{ height: v == null ? 0 : `${Math.max(3, (v / max) * 100)}%` }}
            />
          </button>
        ))}
      </div>
      <div className="mt-1 flex gap-1 text-center text-[10px] text-stone-400" aria-hidden>
        {days.map((d) => (
          <span key={d} className="flex-1">
            {new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "narrow", timeZone: "UTC" })}
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>{metric.label}, last 14 days</caption>
        <tbody>
          {days.map((d, i) => (
            <tr key={d}>
              <th scope="row">{prettyDate(d, today)}</th>
              <td>{vals[i] != null ? `${metric.fmt(vals[i]!)}${metric.unit}` : "no data"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Setup() {
  return (
    <div className="space-y-2 text-sm text-stone-700 dark:text-stone-300">
      <p>Your iPhone sends these with the same connection as Gym&apos;s Apple Fitness (Health Auto Export), straight to Life Hub.</p>
      <ol className="list-decimal space-y-1 pl-5">
        <li>
          Set up <Link href="/gym#apple" className="underline underline-offset-2">Gym → Apple Fitness</Link> first if you haven&apos;t (it gives you the URL and token).
        </li>
        <li>
          In Health Auto Export: <strong>Automations</strong> → <strong>+</strong> → <strong>REST API</strong>, the same URL and Authorization header.
        </li>
        <li>
          Data type <strong>Health Metrics</strong>, pick <strong>Step Count</strong>, <strong>Sleep Analysis</strong> and <strong>Resting Heart Rate</strong>, format JSON,
          aggregate by <strong>day</strong>. Turn it on.
        </li>
      </ol>
      <p className="text-stone-500">
        Or a Shortcut: POST JSON like <code>{`{"date":"2026-12-16","steps":8400,"sleep_hours":7.2,"resting_hr":58}`}</code>. Private to you, never sent to Claude.
      </p>
    </div>
  );
}
