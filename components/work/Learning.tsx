"use client";
import { useState } from "react";
import { Sheet } from "@/components/Sheet";
import { WEEKDAYS } from "@/lib/home";
import { weekdayIndex } from "@/lib/time";
import { skillProgress, type Skill } from "@/lib/work";
import type { WorkApi } from "./useWork";
import { Chip, Field, Group, H2 } from "./WorkView";

const FULL_DAYS = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];
const IDEAS = ["SQL tuning", "Power BI", "BA certification"];

export function Learning({ w }: { w: WorkApi }) {
  const [edit, setEdit] = useState<Partial<Skill> | null>(null);
  const active = w.skills.filter((s) => s.status !== "done");
  const done = w.skills.filter((s) => s.status === "done");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm text-stone-600 dark:text-stone-400">
          One small step a week. On each skill&apos;s day, its next step shows up on Today as a Work task.
        </p>
        <button className="btn-primary" onClick={() => setEdit({})}>
          Add a skill
        </button>
      </div>
      {w.skills.length === 0 && (
        <section className="card space-y-3 p-4">
          <p className="text-stone-500">What do you want to get better at?</p>
          <div className="flex flex-wrap gap-2">
            {IDEAS.map((n) => (
              <button key={n} className="btn-outline" onClick={() => setEdit({ name: n })}>
                + {n}
              </button>
            ))}
          </div>
        </section>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {active.map((s) => (
          <SkillCard key={s.id} w={w} skill={s} onEdit={() => setEdit(s)} />
        ))}
      </div>
      {done.length > 0 && (
        <section>
          <H2>Learned</H2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {done.map((s) => (
              <li key={s.id}>
                <button
                  className="rounded-full bg-green-100 px-3 py-1 text-sm text-green-900 dark:bg-green-950 dark:text-green-200"
                  onClick={() => setEdit(s)}
                >
                  ✓ {s.name}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {edit && <SkillSheet w={w} skill={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function SkillCard({ w, skill, onEdit }: { w: WorkApi; skill: Skill; onEdit: () => void }) {
  const steps = w.steps.filter((s) => s.skill_id === skill.id).sort((a, b) => a.sort - b.sort);
  const p = skillProgress(steps);
  const [step, setStep] = useState("");
  const add = async () => {
    if (step.trim() && !(await w.addStep(skill.id, step))) setStep("");
  };
  return (
    <section className={`card space-y-3 p-4 ${skill.status === "paused" ? "opacity-70" : ""}`} aria-label={skill.name}>
      <div className="flex items-start gap-2">
        <div className="mr-auto">
          <h3 className="text-lg font-semibold">{skill.name}</h3>
          <p className="text-sm text-stone-500">
            {skill.status === "paused" ? "Paused" : `${FULL_DAYS[skill.weekday]} · ${skill.minutes} min`}
            {skill.why ? ` · ${skill.why}` : ""}
          </p>
        </div>
        <button className="btn-ghost text-sm" onClick={onEdit}>
          Edit
        </button>
      </div>
      {p.total > 0 && (
        <div>
          <div className="mb-1 flex justify-between text-xs text-stone-500">
            <span>{p.next ? `Next: ${p.next.title}` : "All steps done"}</span>
            <span className="tnum">
              {p.done}/{p.total}
            </span>
          </div>
          <div
            className="h-2 rounded-full bg-stone-200 dark:bg-stone-700"
            role="progressbar"
            aria-label={`${skill.name} progress`}
            aria-valuenow={p.done}
            aria-valuemin={0}
            aria-valuemax={p.total}
          >
            <div className="h-2 rounded-full bg-blue-600" style={{ width: `${(p.done / p.total) * 100}%` }} />
          </div>
        </div>
      )}
      <ul className="space-y-1">
        {steps.map((s) => (
          <li key={s.id} className="group flex min-h-10 items-center gap-2">
            <input type="checkbox" className="h-5 w-5" checked={!!s.done_on} onChange={() => w.toggleStep(s)} aria-label={s.title} />
            <span className={`flex-1 ${s.done_on ? "text-stone-400 line-through" : ""}`}>{s.title}</span>
            <button className="text-stone-400 hover:text-red-600" aria-label={`Remove step: ${s.title}`} onClick={() => w.deleteStep(s.id)}>
              ✕
            </button>
          </li>
        ))}
      </ul>
      <div className="flex gap-1">
        <input
          className="input min-w-0 flex-1"
          value={step}
          onChange={(e) => setStep(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          placeholder="A small step (30 min or less)"
          aria-label={`New step for ${skill.name}`}
        />
        <button className="btn-outline" onClick={add} disabled={!step.trim()}>
          Add
        </button>
      </div>
    </section>
  );
}

function SkillSheet({ w, skill, onClose }: { w: WorkApi; skill: Partial<Skill>; onClose: () => void }) {
  const [name, setName] = useState(skill.name ?? "");
  const [why, setWhy] = useState(skill.why ?? "");
  const [weekday, setWeekday] = useState(skill.weekday ?? 5);
  const [minutes, setMinutes] = useState(skill.minutes ?? 30);
  const [status, setStatus] = useState<Skill["status"]>(skill.status ?? "active");
  const [steps, setSteps] = useState("");
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const r = await w.saveSkill({ id: skill.id, name, why, weekday, minutes, status });
    if (r.error || !r.id) return setError(r.error ?? "Couldn't save.");
    for (const line of steps
      .split("\n")
      .map((l) => l.replace(/^[-•*\d.)\s]+/, "").trim())
      .filter(Boolean))
      await w.addStep(r.id, line);
    // A skill for today's weekday gets its first task now, not tomorrow.
    if (status === "active" && weekday === weekdayIndex(w.today)) await w.runLearning();
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={skill.id ? (skill.name ?? "Skill") : "Add a skill"}>
      <div className="space-y-3">
        <Field label="Skill">
          <input className="input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="SQL tuning" />
        </Field>
        <Field label="Why (optional)">
          <input
            className="input"
            value={why}
            maxLength={500}
            onChange={(e) => setWhy(e.target.value)}
            placeholder="Faster month-end reports"
          />
        </Field>
        <Group label="Day">
          <div className="flex flex-wrap gap-1">
            {WEEKDAYS.map((d, i) => (
              <Chip key={d} on={weekday === i} onClick={() => setWeekday(i)} label={FULL_DAYS[i]}>
                {d}
              </Chip>
            ))}
          </div>
        </Group>
        <Group label="Time each week">
          <div className="flex flex-wrap gap-1">
            {[15, 30, 45, 60, 90].map((m) => (
              <Chip key={m} on={minutes === m} onClick={() => setMinutes(m)}>
                {m} min
              </Chip>
            ))}
          </div>
        </Group>
        {!skill.id && (
          <Field label="First steps (one per line, optional)">
            <textarea
              className="input min-h-24"
              value={steps}
              onChange={(e) => setSteps(e.target.value)}
              placeholder={"Read about execution plans\nFind the slowest report query\nAdd one index and time it"}
            />
          </Field>
        )}
        {skill.id && (
          <Group label="Status">
            <div className="flex flex-wrap gap-1">
              {(["active", "paused", "done"] as const).map((s) => (
                <Chip key={s} on={status === s} onClick={() => setStatus(s)}>
                  {s === "done" ? "Learned it" : s === "paused" ? "Paused" : "Active"}
                </Chip>
              ))}
            </div>
          </Group>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-2">
          {skill.id && (
            <button
              className="btn-ghost text-red-600"
              onClick={async () => {
                await w.deleteSkill(skill.id!);
                onClose();
              }}
            >
              Delete
            </button>
          )}
          <button className="btn-primary flex-1" disabled={!name.trim()} onClick={save}>
            Save
          </button>
        </div>
      </div>
    </Sheet>
  );
}
