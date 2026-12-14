"use client";
import { useState } from "react";
import { Sheet } from "@/components/Sheet";
import { addDays, prettyDate } from "@/lib/time";
import { SYSTEMS, matchIncident, minutesLabel, oncallStats, systemLabel, type Incident, type OncallSystem } from "@/lib/work";
import type { WorkApi } from "./useWork";
import { Chip, Field, Group } from "./WorkView";

const TIMES: [number, string][] = [
  [15, "15m"],
  [30, "30m"],
  [60, "1h"],
  [120, "2h"],
  [240, "4h"],
];

export function IncidentCard({ i, today, onClick }: { i: Incident; today: string; onClick?: () => void }) {
  const body = (
    <>
      <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
        <span className="rounded bg-blue-100 px-1.5 py-0.5 font-semibold text-blue-900 dark:bg-blue-950 dark:text-blue-200">
          {systemLabel(i)}
        </span>
        <span className="tnum">{prettyDate(i.happened_on, today)}</span>
        {i.minutes ? <span className="tnum">· {minutesLabel(i.minutes)}</span> : null}
      </div>
      <div className="mt-1 font-medium">{i.symptom}</div>
      {i.root_cause && (
        <div className="mt-1 text-sm">
          <span className="text-stone-500">Cause: </span>
          {i.root_cause}
        </div>
      )}
      {i.fix && (
        <div className="mt-0.5 whitespace-pre-line text-sm">
          <span className="text-stone-500">Fix: </span>
          {i.fix}
        </div>
      )}
    </>
  );
  return onClick ? (
    <button className="card block w-full p-3 text-left" onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className="rounded-xl border border-stone-200 p-3 dark:border-stone-700">{body}</div>
  );
}

export function Oncall({ w }: { w: WorkApi }) {
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<Partial<Incident> | null>(null);
  const stats = oncallStats(w.incidents, addDays(w.today, -90));
  const shown = w.incidents.filter((i) => matchIncident(i, q));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Last 90 days" value={String(stats.count)} />
        <Stat label="Avg. to fix" value={stats.avgMinutes ? minutesLabel(stats.avgMinutes) : "—"} />
        <Stat label="Most often" value={stats.top ? `${stats.top.system} · ${stats.top.count}` : "—"} />
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          className="input min-w-0 flex-1"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search symptoms, causes, fixes…"
          aria-label="Search the on-call log"
        />
        <button className="btn-primary" onClick={() => setEdit({ happened_on: w.today, system: "WMS" })}>
          Log an incident
        </button>
      </div>
      {w.incidents.length === 0 ? (
        <p className="card p-4 text-stone-500">
          Nothing logged yet. Each fix you write down becomes your own runbook, and the brain dump on Today can ask &ldquo;Seen this
          before?&rdquo;
        </p>
      ) : (
        <section className="grid gap-2 md:grid-cols-2" aria-label="On-call log">
          {shown.map((i) => (
            <IncidentCard key={i.id} i={i} today={w.today} onClick={() => setEdit(i)} />
          ))}
          {shown.length === 0 && <p className="text-stone-500">Nothing matches &ldquo;{q}&rdquo;.</p>}
        </section>
      )}
      {edit && <IncidentSheet w={w} incident={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card p-3">
      <div className="text-xs text-stone-500">{label}</div>
      <div className="tnum truncate text-lg font-semibold">{value}</div>
    </div>
  );
}

function IncidentSheet({ w, incident, onClose }: { w: WorkApi; incident: Partial<Incident>; onClose: () => void }) {
  const [day, setDay] = useState(incident.happened_on ?? w.today);
  const [system, setSystem] = useState<OncallSystem>(incident.system ?? "other");
  const [other, setOther] = useState(incident.system_other ?? "");
  const [symptom, setSymptom] = useState(incident.symptom ?? "");
  const [cause, setCause] = useState(incident.root_cause ?? "");
  const [fix, setFix] = useState(incident.fix ?? "");
  const [minutes, setMinutes] = useState(incident.minutes ? String(incident.minutes) : "");
  const [asWin, setAsWin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mins = Number(minutes) || null;
  const save = async () => {
    const err = await w.saveIncident({
      id: incident.id,
      happened_on: day,
      system,
      system_other: other,
      symptom,
      root_cause: cause,
      fix,
      minutes: mins && mins > 0 ? Math.round(mins) : null,
    });
    if (err) return setError(err);
    if (asWin) {
      const sys = system === "other" ? other.trim() || "an issue" : system;
      await w.saveWin({ day, text: `On-call: fixed ${sys} (${symptom.trim()})`.slice(0, 500), tags: ["on-call"] });
    }
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={incident.id ? "On-call incident" : "Log an incident"} wide>
      <div className="space-y-3">
        <Group label="System">
          <div className="flex flex-wrap gap-1">
            {SYSTEMS.map((s) => (
              <Chip key={s} on={system === s} onClick={() => setSystem(s)}>
                {s === "other" ? "Other" : s}
              </Chip>
            ))}
          </div>
        </Group>
        {system === "other" && (
          <Field label="Which system?">
            <input
              className="input"
              value={other}
              maxLength={60}
              onChange={(e) => setOther(e.target.value)}
              placeholder="Printer server, VPN…"
            />
          </Field>
        )}
        <Field label="Symptom">
          <input
            className="input"
            value={symptom}
            maxLength={1000}
            onChange={(e) => setSymptom(e.target.value)}
            placeholder="Pick tickets not printing for wave 3"
          />
        </Field>
        <Field label="Root cause">
          <input
            className="input"
            value={cause}
            maxLength={2000}
            onChange={(e) => setCause(e.target.value)}
            placeholder="SSRS subscription stuck"
          />
        </Field>
        <Field label="Fix (the steps, for next time)">
          <textarea
            className="input min-h-24"
            value={fix}
            maxLength={4000}
            onChange={(e) => setFix(e.target.value)}
            placeholder="Restarted the report server service, re-ran the subscription"
          />
        </Field>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="When">
            <input className="input" type="date" value={day} max={w.today} onChange={(e) => setDay(e.target.value)} />
          </Field>
          <Group label="Time to resolve">
            <div className="flex flex-wrap items-center gap-1">
              {TIMES.map(([m, l]) => (
                <Chip key={m} on={mins === m} onClick={() => setMinutes(String(m))}>
                  {l}
                </Chip>
              ))}
              <input
                className="input w-24"
                inputMode="numeric"
                value={minutes}
                onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ""))}
                aria-label="Minutes to resolve"
                placeholder="min"
              />
            </div>
          </Group>
        </div>
        {!incident.id && (
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" className="h-5 w-5" checked={asWin} onChange={(e) => setAsWin(e.target.checked)} />
            Log it as a win too
          </label>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-2">
          {incident.id && (
            <button
              className="btn-ghost text-red-600"
              onClick={async () => {
                await w.deleteIncident(incident.id!);
                onClose();
              }}
            >
              Delete
            </button>
          )}
          <button className="btn-primary flex-1" disabled={!symptom.trim() || !day} onClick={save}>
            Save
          </button>
        </div>
      </div>
    </Sheet>
  );
}
