"use client";
import { useState } from "react";
import { EVERY, checkLine, checkupList, everyText, presetsToOffer, type CheckItem, type Checkup } from "@/lib/checkups";
import { prettyDateYear } from "@/lib/time";
import type { HealthApi } from "./useHealth";

const TONE: Record<CheckItem["state"], string> = {
  due: "text-amber-700 dark:text-amber-300",
  soon: "text-amber-700 dark:text-amber-300",
  never: "text-stone-500",
  booked: "text-green-700 dark:text-green-400",
  ok: "text-stone-500",
};

/** Health → Doctors & visits: every check-up in one list, most urgent first, with Done ✓ and a first date. */
export function CheckupsCard({ h, onError }: { h: HealthApi; onError: (e: string | null) => void }) {
  const [form, setForm] = useState<Checkup | "new" | null>(null);
  const [draft, setDraft] = useState<{ name: string; months: number } | null>(null);
  const items = checkupList(h.providers, h.visits, h.checkups, h.today);
  const ideas = h.checkupsReady ? presetsToOffer(h.providers, h.checkups) : [];
  const pretty = (d: string) => prettyDateYear(d, h.today);

  const record = async (i: CheckItem, day: string) => {
    onError(null);
    if (i.provider) {
      const { error } = await h.supabase.from("health_visits").insert({ user_id: h.userId, provider_id: i.provider.id, visit_on: day, reason: i.provider.kind === "dentist" ? "Cleaning" : "Checkup" });
      if (error) return onError(error.message);
      // The visit answers any open "Book a checkup" task.
      await h.supabase.from("tasks").update({ status: "done", completed_at: new Date().toISOString() }).eq("health_provider_id", i.provider.id).eq("health_task", "checkup").in("status", ["todo", "doing"]);
      await h.sync();
    } else if (i.checkup) {
      const { error } = await h.supabase.from("health_checkups").update({ last_on: day }).eq("id", i.checkup.id);
      if (error) return onError(error.message);
      await h.reload();
    }
  };

  return (
    <section className="card min-w-0 space-y-2 p-4 md:col-span-2" aria-label="Check-ups">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Check-ups</h2>
        {h.checkupsReady && (
          <button
            className="btn-outline min-h-10 px-3 text-sm"
            onClick={() => {
              setDraft(null);
              setForm(form ? null : "new");
            }}
          >
            {form ? "Cancel" : "+ Add check-up"}
          </button>
        )}
      </div>
      {!h.checkupsReady && (
        <p className="text-sm text-stone-500">
          To add your own (flu shot, blood work...), run <code>supabase/migrations/20270207000000_checkups.sql</code> in Supabase.
        </p>
      )}
      {form && <CheckupForm key={typeof form === "string" ? `new:${draft?.name ?? ""}` : form.id} h={h} onError={onError} checkup={form === "new" ? null : form} draft={draft} onDone={() => setForm(null)} />}
      {items.length === 0 && !form && <p className="text-sm text-stone-500">Nothing yet. Give a doctor a checkup schedule, or add your own below. Due ones show on Today a month ahead.</p>}
      {items.length > 0 && (
        <ul className="divide-y divide-stone-100 dark:divide-stone-800">
          {items.map((i) => (
            <Row key={i.key} i={i} today={h.today} pretty={pretty} onRecord={record} onEdit={i.checkup ? () => setForm(i.checkup!) : undefined} />
          ))}
        </ul>
      )}
      {ideas.length > 0 && !form && (
        <div className="pt-1">
          <p className="mb-1 text-sm text-stone-500">Ideas</p>
          <div className="flex flex-wrap gap-2">
            {ideas.map((p) => (
              <button
                key={p.name}
                className="btn-outline min-h-10 px-3 text-sm"
                onClick={() => {
                  setDraft({ name: p.name, months: p.months });
                  setForm("new");
                }}
              >
                + {p.name}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-stone-400">How often is up to you; your doctor can say what&apos;s right for you.</p>
        </div>
      )}
    </section>
  );
}

function Row({ i, today, pretty, onRecord, onEdit }: { i: CheckItem; today: string; pretty: (d: string) => string; onRecord: (i: CheckItem, day: string) => Promise<void>; onEdit?: () => void }) {
  const [open, setOpen] = useState(i.state === "never");
  const [day, setDay] = useState(today);
  const [busy, setBusy] = useState(false);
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
        <span className="text-xl" aria-hidden>
          {i.emoji}
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-medium">{i.name}</div>
          <div className={`text-sm ${TONE[i.state]}`}>{checkLine(i, pretty)}</div>
          <div className="text-sm text-stone-500">
            {everyText(i.every)}
            {i.last ? ` · last ${pretty(i.last)}` : ""}
          </div>
          {open && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label className="text-sm text-stone-500" htmlFor={`d-${i.key}`}>
                {i.state === "never" ? "Last time" : "Went on"}
              </label>
              <input id={`d-${i.key}`} type="date" className="input w-auto" value={day} max={today} onChange={(e) => setDay(e.target.value)} aria-label={`${i.state === "never" ? "Last time" : "Went on"} for ${i.name}`} />
              <button className="btn-primary min-h-10 px-3 text-sm" disabled={busy || !day || day > today} onClick={save} aria-label={`Save date for ${i.name}`}>
                Save
              </button>
            </div>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end">
          {i.state !== "never" && i.state !== "booked" && !open && (
            <button className="btn-outline min-h-10 px-3 text-sm" onClick={() => setOpen(true)} aria-label={`Done: ${i.name}`}>
              Done ✓
            </button>
          )}
          {onEdit && (
            <button className="btn-ghost min-h-10 px-2 text-sm" onClick={onEdit} aria-label={`Edit ${i.name}`}>
              Edit
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

function CheckupForm({ h, onError, checkup, draft, onDone }: { h: HealthApi; onError: (e: string | null) => void; checkup: Checkup | null; draft: { name: string; months: number } | null; onDone: () => void }) {
  const [name, setName] = useState(checkup?.name ?? draft?.name ?? "");
  const [months, setMonths] = useState(checkup?.every_months ?? draft?.months ?? 12);
  const [last, setLast] = useState(checkup?.last_on ?? "");
  const [notes, setNotes] = useState(checkup?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return onError("Give it a name.");
    if (last && last > h.today) return onError("The last time can't be in the future. Booked visits go under Appointments.");
    setBusy(true);
    const row = { name: name.trim().slice(0, 80), every_months: months, last_on: last || null, notes: notes.trim().slice(0, 1000) || null };
    const { error } = checkup ? await h.supabase.from("health_checkups").update(row).eq("id", checkup.id) : await h.supabase.from("health_checkups").insert({ ...row, user_id: h.userId });
    setBusy(false);
    if (error) return onError(error.message);
    onError(null);
    await h.reload();
    onDone();
  };
  const remove = async () => {
    if (!checkup || !window.confirm(`Remove ${checkup.name}?`)) return;
    await h.supabase.from("health_checkups").delete().eq("id", checkup.id);
    await h.reload();
    onDone();
  };
  const options = EVERY.some((e) => e.months === months) ? EVERY : [...EVERY, { months, label: everyText(months) }];
  return (
    <form className="space-y-2 rounded-xl bg-stone-50 p-3 dark:bg-stone-900" aria-label="Check-up" onSubmit={save}>
      <input className="input w-full" value={name} onChange={(e) => setName(e.target.value)} placeholder="Flu shot, blood work, skin check…" aria-label="Name" maxLength={80} autoFocus={!checkup && !draft} />
      <div className="grid gap-2 sm:grid-cols-2">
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
          <span className="mb-1 block text-stone-500">Last time (optional)</span>
          <input type="date" className="input w-full" value={last} max={h.today} onChange={(e) => setLast(e.target.value)} />
        </label>
      </div>
      <input className="input w-full" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes (where you go, what to ask)" aria-label="Notes" maxLength={1000} />
      <div className="flex gap-2">
        {checkup && (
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
