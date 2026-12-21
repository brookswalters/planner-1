"use client";
import { useState } from "react";
import { SHOT_EVERY, shotEveryText, shotIdeas, shotItems, shotLine, type PetShot, type ShotItem } from "@/lib/pet-shots";
import { prettyDateYear } from "@/lib/time";
import type { useHank } from "./useHank";

type H = ReturnType<typeof useHank>;
const TONE: Record<ShotItem["state"], string> = {
  due: "text-amber-700 dark:text-amber-300",
  soon: "text-amber-700 dark:text-amber-300",
  never: "text-stone-500",
  ok: "text-stone-500",
};

/** A pet's vaccines & checkups: most urgent first, Done ✓ (which logs a vet visit), and ideas for the kind of pet. */
export function PetShots({ h, onError }: { h: H; onError: (e: string | null) => void }) {
  const [form, setForm] = useState<PetShot | { name: string } | null>(null);
  if (!h.pet) return null;
  const pet = h.pet;
  const pretty = (d: string) => prettyDateYear(d, h.today);
  const items = shotItems(h.shots, [pet], h.today);
  const ideas = h.shotsReady ? shotIdeas(pet.species, h.shots) : [];

  const record = async (i: ShotItem, day: string) => {
    onError(null);
    const { error } = await h.supabase.from("pet_shots").update({ last_on: day, due_on: null }).eq("id", i.shot.id);
    if (error) return onError(error.message);
    // One vet visit for the day: add it unless that day already has one.
    if (!h.visits.some((v) => v.visit_on === day)) {
      const { error: vErr } = await h.supabase.from("pet_vet_visits").insert({ pet_id: pet.id, user_id: h.userId, visit_on: day, reason: i.shot.name.slice(0, 200) });
      if (vErr) onError(`Saved, but couldn't add the vet visit: ${vErr.message}`);
    }
    await h.sync();
  };

  return (
    <section className="card p-4" aria-label="Vaccines and checkups">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Vaccines & checkups</h2>
        {h.shotsReady && (
          <button className="btn-outline min-h-10 px-3 text-sm" onClick={() => setForm(form ? null : { name: "" })}>
            {form ? "Cancel" : "+ Add"}
          </button>
        )}
      </div>
      {!h.shotsReady && (
        <p className="text-sm text-stone-500">
          One step first: run <code>supabase/migrations/20270208000000_pet_shots.sql</code> in Supabase.
        </p>
      )}
      {form && <ShotForm key={"id" in form ? form.id : `new:${form.name}`} h={h} shot={"id" in form ? form : null} name={form.name} onError={onError} onDone={() => setForm(null)} />}
      {h.shotsReady && items.length === 0 && !form && (
        <p className="text-sm text-stone-500">Add {pet.name}&apos;s vaccines and yearly exam with when they were last done. You&apos;ll see them on Today a month before they&apos;re due.</p>
      )}
      {items.length > 0 && (
        <ul className="divide-y divide-stone-100 dark:divide-stone-800">
          {items.map((i) => (
            <Row key={i.shot.id} i={i} today={h.today} pretty={pretty} onRecord={record} onEdit={() => setForm(i.shot)} />
          ))}
        </ul>
      )}
      {ideas.length > 0 && !form && (
        <div className="pt-2">
          <div className="flex flex-wrap gap-2">
            {ideas.map((n) => (
              <button key={n} className="btn-outline min-h-10 px-3 text-sm" onClick={() => setForm({ name: n })}>
                + {n}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-stone-400">Your vet decides how often; the certificate shows the next due date.</p>
        </div>
      )}
    </section>
  );
}

function Row({ i, today, pretty, onRecord, onEdit }: { i: ShotItem; today: string; pretty: (d: string) => string; onRecord: (i: ShotItem, day: string) => Promise<void>; onEdit: () => void }) {
  const [open, setOpen] = useState(i.state === "never");
  const [day, setDay] = useState(today);
  const [busy, setBusy] = useState(false);
  const label = i.state === "never" ? "Last done" : "Done on";
  const save = async () => {
    if (!day || day > today) return;
    setBusy(true);
    await onRecord(i, day);
    setBusy(false);
    setOpen(false);
  };
  return (
    <li className="py-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="font-medium">{i.shot.name}</div>
          <div className={`text-sm ${TONE[i.state]}`}>{shotLine(i, pretty)}</div>
          <div className="text-sm text-stone-500">
            {shotEveryText(i.shot.every_months)}
            {i.shot.last_on ? ` · last ${pretty(i.shot.last_on)}` : ""}
          </div>
          {open && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label className="text-sm text-stone-500" htmlFor={`s-${i.shot.id}`}>
                {label}
              </label>
              <input id={`s-${i.shot.id}`} type="date" className="input w-auto" value={day} max={today} onChange={(e) => setDay(e.target.value)} aria-label={`${label} for ${i.shot.name}`} />
              <button className="btn-primary min-h-10 px-3 text-sm" disabled={busy || !day || day > today} onClick={save} aria-label={`Save date for ${i.shot.name}`}>
                Save
              </button>
            </div>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end">
          {i.state !== "never" && !open && (
            <button className="btn-outline min-h-10 px-3 text-sm" onClick={() => setOpen(true)} aria-label={`Done: ${i.shot.name}`}>
              Done ✓
            </button>
          )}
          <button className="btn-ghost min-h-10 px-2 text-sm" onClick={onEdit} aria-label={`Edit ${i.shot.name}`}>
            Edit
          </button>
        </div>
      </div>
    </li>
  );
}

function ShotForm({ h, shot, name: start, onError, onDone }: { h: H; shot: PetShot | null; name: string; onError: (e: string | null) => void; onDone: () => void }) {
  const [name, setName] = useState(shot?.name ?? start);
  const [months, setMonths] = useState(shot?.every_months ?? 12);
  const [last, setLast] = useState(shot?.last_on ?? "");
  const [due, setDue] = useState(shot?.due_on ?? "");
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!h.pet) return;
    if (!name.trim()) return onError("Give it a name.");
    if (last && last > h.today) return onError("Last done can't be in the future. Use Next due for an upcoming date.");
    setBusy(true);
    const row = { name: name.trim().slice(0, 80), every_months: months, last_on: last || null, due_on: due || null };
    const { error } = shot ? await h.supabase.from("pet_shots").update(row).eq("id", shot.id) : await h.supabase.from("pet_shots").insert({ ...row, pet_id: h.pet.id, user_id: h.userId });
    setBusy(false);
    if (error) return onError(error.message);
    onError(null);
    await h.reload();
    onDone();
  };
  const remove = async () => {
    if (!shot || !window.confirm(`Remove ${shot.name}?`)) return;
    await h.supabase.from("pet_shots").delete().eq("id", shot.id);
    await h.reload();
    onDone();
  };
  const options = SHOT_EVERY.some((e) => e.months === months) ? SHOT_EVERY : [...SHOT_EVERY, { months, label: shotEveryText(months) }];
  return (
    <form className="mb-2 space-y-2 rounded-xl bg-stone-50 p-3 dark:bg-stone-900" aria-label="Vaccine or checkup" onSubmit={save}>
      <input className="input w-full" value={name} onChange={(e) => setName(e.target.value)} placeholder="Rabies, yearly exam…" aria-label="Name" maxLength={80} autoFocus={!shot && !start} />
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="text-sm">
          <span className="mb-1 block text-stone-500">How often</span>
          <select className="input w-full" value={months} onChange={(e) => setMonths(Number(e.target.value))}>
            {options.map((o) => (
              <option key={o.months} value={o.months}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-stone-500">Last done</span>
          <input type="date" className="input w-full" value={last} max={h.today} onChange={(e) => setLast(e.target.value)} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-stone-500">Next due (optional)</span>
          <input type="date" className="input w-full" value={due} onChange={(e) => setDue(e.target.value)} />
        </label>
      </div>
      <p className="text-xs text-stone-400">Next due is only needed when the certificate says a different date.</p>
      <div className="flex gap-2">
        {shot && (
          <button type="button" className="btn-ghost text-red-600" onClick={remove}>
            Remove
          </button>
        )}
        <button className="btn-primary flex-1" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}
