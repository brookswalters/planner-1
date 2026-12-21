"use client";
import { MoodTab } from "@/components/mood/MoodTab";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  INFO_FIELDS,
  LOG_KINDS,
  PROVIDER_KINDS,
  checkupState,
  everyLabel,
  infoText,
  kindOf,
  logKindOf,
  lowSupply,
  measures,
  nextDose,
  safeUrl,
  spanLabel,
  splitVisits,
  telHref,
  type HealthInfo,
  type LogEntry,
  type LogKind,
  type Med,
  type Provider,
  type ProviderKind,
  type Visit,
} from "@/lib/health";
import { formatClock, fromTimeInput, prettyDate } from "@/lib/time";
import { CheckupsCard } from "./Checkups";
import { SleepSteps, dailyLine, useDaily } from "./SleepSteps";
import { useHealth, type HealthApi } from "./useHealth";

type Tab = "visits" | "meds" | "log" | "sleep" | "mood" | "card";
const H2 = ({ children }: { children: ReactNode }) => <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{children}</h2>;
const clock = (hhmm: string | null) => (hhmm ? formatClock(+hhmm.slice(0, 2) * 60 + +hhmm.slice(3, 5)) : "");
const blank = (s: string) => s.trim() || null;
const intOrNull = (s: string) => (s.trim() === "" || Number.isNaN(Number(s)) ? null : Math.round(Number(s)));

export function HealthView() {
  const h = useHealth();
  const daily = useDaily(h.userId, h.today);
  const [tab, setTab] = useState<Tab>("visits");
  // /health#mood (from Today's check-in) opens on that tab.
  useEffect(() => {
    const t = setTimeout(() => {
      const want = location.hash.slice(1);
      if (["visits", "meds", "log", "sleep", "mood", "card"].includes(want)) setTab(want as Tab);
    }, 0);
    return () => clearTimeout(t);
  }, []);
  const [err, setErr] = useState<string | null>(null);

  if (!h.loaded) return <p className="text-stone-500">Loading…</p>;
  if (!h.ready)
    return (
      <div className="mx-auto max-w-xl space-y-3">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Health</h1>
        <p className="card p-4 text-stone-600 dark:text-stone-400">
          Health needs one database update: run <code>supabase/migrations/20270105000000_health.sql</code> in the Supabase SQL editor, then reload.
        </p>
      </div>
    );

  const { upcoming } = splitVisits(h.visits, h.today);
  const next = upcoming[0];
  const dueMeds = h.meds.filter((m) => m.active && nextDose(m, h.today) <= h.today);
  const ongoing = h.logs.filter((e) => ["symptom", "sick", "injury"].includes(e.kind) && !e.ended_on);
  const provName = (id: string | null) => h.providers.find((p) => p.id === id)?.name;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <header>
        <div className="flex items-baseline justify-between gap-2">
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Health</h1>
          <Link href="/gym" className="-my-3 inline-block py-3 text-sm text-stone-500 underline-offset-2 hover:underline">
            🏋️ Gym →
          </Link>
        </div>
        <p className="text-sm text-stone-500">
          {next ? `Next: ${provName(next.provider_id) ?? next.reason}, ${prettyDate(next.visit_on, h.today)}${next.visit_time ? ` at ${clock(next.visit_time)}` : ""}` : "No appointments coming up"}
          {dueMeds.length ? ` · ${dueMeds.length} to take today` : ""}
          {ongoing.length ? ` · ${ongoing.length} still going` : ""}
        </p>
        {dailyLine(daily.rows, h.today) && (
          <button className="text-sm text-stone-500 underline-offset-2 hover:underline" onClick={() => setTab("sleep")}>
            😴 {dailyLine(daily.rows, h.today)}
          </button>
        )}
        <p className="mt-1 text-xs text-stone-400">Private to you. Never sent to Claude or shared.</p>
      </header>

      <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Health sections">
        {(
          [
            ["visits", "Doctors & visits"],
            ["meds", `Meds${dueMeds.length ? ` (${dueMeds.length})` : ""}`],
            ["log", "Log"],
            ["sleep", "Sleep & steps"],
            ["mood", "Mood"],
            ["card", "Info card"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`btn shrink-0 px-4 ${tab === id ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "text-stone-600 dark:text-stone-400"}`}
          >
            {id === "visits" || id === "sleep" ? (
              <>
                <span className="sm:hidden">{id === "visits" ? "Visits" : "Sleep"}</span>
                <span className="hidden sm:inline">{label}</span>
              </>
            ) : (
              label
            )}
          </button>
        ))}
      </div>
      {err && (
        <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {err}
        </p>
      )}

      {tab === "visits" && <VisitsTab h={h} onError={setErr} />}
      {tab === "meds" && <MedsTab h={h} onError={setErr} />}
      {tab === "log" && <LogTab h={h} onError={setErr} />}
      {tab === "sleep" && <SleepSteps rows={daily.rows} ready={daily.ready} today={h.today} />}
      {tab === "mood" && <MoodTab />}
      {tab === "card" && <CardTab h={h} onError={setErr} />}
    </div>
  );
}

// ---- Doctors & visits -------------------------------------------------------------------------

function VisitsTab({ h, onError }: { h: HealthApi; onError: (e: string | null) => void }) {
  const { upcoming, past } = splitVisits(h.visits, h.today);
  const [adding, setAdding] = useState(false);
  const [showPast, setShowPast] = useState(5);
  const prov = (id: string | null) => h.providers.find((p) => p.id === id);

  const remove = async (v: Visit) => {
    if (!window.confirm(`Remove “${v.reason}” on ${prettyDate(v.visit_on, h.today)}?`)) return;
    if (v.task_id) await h.supabase.from("tasks").delete().eq("id", v.task_id).neq("status", "done");
    await h.supabase.from("health_visits").delete().eq("id", v.id);
    await h.sync();
  };
  const saveNotes = async (v: Visit, text: string) => {
    if ((v.notes ?? "") === text.trim()) return;
    const { error } = await h.supabase.from("health_visits").update({ notes: blank(text) }).eq("id", v.id);
    onError(error?.message ?? null);
    h.reload();
  };

  const visitRow = (v: Visit, isPast: boolean) => {
    const p = prov(v.provider_id);
    return (
      <li key={v.id} className="py-3">
        <div className="flex items-start gap-3">
          <span className="text-xl" aria-hidden>
            {p ? kindOf(p.kind).emoji : "🩺"}
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-medium">{v.reason}</div>
            <div className="text-sm text-stone-500">
              {prettyDate(v.visit_on, h.today)}
              {v.visit_time ? ` · ${clock(v.visit_time)}` : ""}
              {p ? ` · ${p.name}` : ""}
            </div>
          </div>
          <button className="btn-ghost -my-1.5 h-11 w-11 shrink-0 px-0 text-stone-400" onClick={() => remove(v)} aria-label={`Remove ${v.reason}`}>
            ✕
          </button>
        </div>
        {isPast && (
          <textarea
            className="input mt-2 min-h-16 text-sm"
            defaultValue={v.notes ?? ""}
            placeholder="What the doctor said, tests, next steps…"
            aria-label={`Notes for ${v.reason}`}
            onBlur={(e) => saveNotes(v, e.target.value)}
          />
        )}
      </li>
    );
  };

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <CheckupsCard h={h} onError={onError} />
      <section className="card min-w-0 space-y-2 p-4" aria-label="Appointments">
        <div className="flex items-center justify-between gap-2">
          <H2>Appointments</H2>
          <button className="btn-outline min-h-10 px-3 text-sm" onClick={() => setAdding(!adding)}>
            {adding ? "Cancel" : "+ Add visit"}
          </button>
        </div>
        {adding && (
          <VisitForm
            h={h}
            onError={onError}
            onDone={() => setAdding(false)}
          />
        )}
        {upcoming.length === 0 && !adding && <p className="py-2 text-sm text-stone-500">Nothing booked. Add one and it goes on Today with a reminder.</p>}
        <ul className="divide-y divide-stone-100 dark:divide-stone-800">{upcoming.map((v) => visitRow(v, false))}</ul>
        {past.length > 0 && (
          <>
            <h3 className="pt-3 text-sm font-semibold text-stone-500">Past visits</h3>
            <ul className="divide-y divide-stone-100 dark:divide-stone-800">{past.slice(0, showPast).map((v) => visitRow(v, true))}</ul>
            {past.length > showPast && (
              <button className="btn-ghost text-sm" onClick={() => setShowPast(showPast + 10)}>
                Show more ({past.length - showPast})
              </button>
            )}
          </>
        )}
      </section>
      <ProvidersSection h={h} onError={onError} />
    </div>
  );
}

function VisitForm({ h, onError, onDone }: { h: HealthApi; onError: (e: string | null) => void; onDone: () => void }) {
  const [providerId, setProviderId] = useState(h.providers[0]?.id ?? "");
  const [day, setDay] = useState(h.today);
  const [time, setTime] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const p = h.providers.find((x) => x.id === providerId);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const why = reason.trim() || (p ? (p.kind === "dentist" ? "Cleaning" : "Checkup") : "");
    if (!day || !why) return onError("Add a date and what the visit is for.");
    setBusy(true);
    let task_id: string | null = null;
    if (day >= h.today) {
      const { data, error } = await h.supabase
        .from("tasks")
        .insert({
          title: `${p ? `${p.name}: ` : ""}${why}`.slice(0, 200),
          area: "health",
          plan_date: day,
          start_at: time ? fromTimeInput(day, time) : null,
          duration_min: 60,
          priority: 1,
          source: "health",
        })
        .select("id")
        .single();
      if (error) {
        setBusy(false);
        return onError(error.message);
      }
      task_id = data.id;
    }
    const { error } = await h.supabase.from("health_visits").insert({
      user_id: h.userId,
      provider_id: providerId || null,
      visit_on: day,
      visit_time: time || null,
      reason: why.slice(0, 200),
      notes: blank(notes),
      task_id,
    });
    setBusy(false);
    onError(error?.message ?? null);
    if (error) return;
    onDone();
    await h.sync();
  };

  return (
    <form onSubmit={save} className="grid grid-cols-2 gap-2 rounded-xl bg-stone-50 p-3 dark:bg-stone-950">
      <label className="col-span-2 text-sm">
        Who
        <select className="input mt-1" value={providerId} onChange={(e) => setProviderId(e.target.value)}>
          <option value="">Not listed</option>
          {h.providers.map((x) => (
            <option key={x.id} value={x.id}>
              {kindOf(x.kind).emoji} {x.name}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        Date
        <input className="input mt-1" type="date" value={day} onChange={(e) => setDay(e.target.value)} required />
      </label>
      <label className="text-sm">
        Time
        <input className="input mt-1" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
      </label>
      <label className="col-span-2 text-sm">
        For
        <input className="input mt-1" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={p?.kind === "dentist" ? "Cleaning" : "Checkup, follow-up, blood work…"} maxLength={200} />
      </label>
      <label className="col-span-2 text-sm">
        Notes
        <textarea className="input mt-1 min-h-16" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Questions to ask, fasting, what to bring…" />
      </label>
      <button className="btn-primary col-span-2" disabled={busy}>
        Save visit
      </button>
      <p className="col-span-2 text-xs text-stone-500">Upcoming visits go on Today as a Health task{time ? " with a reminder before it" : ""}. Reminders on your lock screen just say “Health appointment”.</p>
    </form>
  );
}

function ProvidersSection({ h, onError }: { h: HealthApi; onError: (e: string | null) => void }) {
  const [editing, setEditing] = useState<Provider | "new" | null>(null);
  const remove = async (p: Provider) => {
    if (!window.confirm(`Remove ${p.name}? Visits stay, without the doctor's name.`)) return;
    await h.supabase.from("tasks").delete().eq("health_provider_id", p.id).in("status", ["todo", "doing"]);
    await h.supabase.from("health_providers").delete().eq("id", p.id);
    await h.sync();
  };
  return (
    <section className="card min-w-0 space-y-2 p-4" aria-label="Doctors">
      <div className="flex items-center justify-between gap-2">
        <H2>Doctors</H2>
        {editing === null && (
          <button className="btn-outline min-h-10 px-3 text-sm" onClick={() => setEditing("new")}>
            + Add doctor
          </button>
        )}
      </div>
      {editing === "new" && <ProviderForm h={h} onError={onError} onDone={() => setEditing(null)} />}
      {h.providers.length === 0 && editing === null && (
        <p className="py-2 text-sm text-stone-500">Add your doctor, dentist and eye doctor. With a checkup schedule, “Book a checkup” lands on Today when it&apos;s time.</p>
      )}
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {h.providers.map((p) =>
          editing !== "new" && editing?.id === p.id ? (
            <li key={p.id} className="py-3">
              <ProviderForm h={h} onError={onError} onDone={() => setEditing(null)} provider={p} />
            </li>
          ) : (
            <ProviderRow key={p.id} h={h} p={p} onEdit={() => setEditing(p)} onRemove={() => remove(p)} />
          ),
        )}
      </ul>
    </section>
  );
}

function ProviderRow({ h, p, onEdit, onRemove }: { h: HealthApi; p: Provider; onEdit: () => void; onRemove: () => void }) {
  const k = kindOf(p.kind);
  const c = checkupState(p, h.visits, h.today);
  const tel = telHref(p.phone);
  const portal = safeUrl(p.portal_url);
  const line =
    c.state === "due"
      ? { text: `Checkup due since ${prettyDate(c.due, h.today)}. Book one.`, cls: "text-amber-700 dark:text-amber-300" }
      : c.state === "ok"
        ? { text: `Next checkup around ${prettyDate(c.due, h.today)}`, cls: "text-stone-500" }
        : c.state === "booked"
          ? { text: `Booked ${prettyDate(c.on, h.today)}`, cls: "text-green-700 dark:text-green-400" }
          : c.state === "never"
            ? { text: `Checkups every ${p.checkup_every_months} months. Log a visit to start the clock.`, cls: "text-stone-500" }
            : null;
  return (
    <li className="py-3">
      <div className="flex items-start gap-3">
        <span className="text-xl" aria-hidden>
          {k.emoji}
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-medium">{p.name}</div>
          <div className="text-sm text-stone-500">{k.label}</div>
          {line && <div className={`text-sm ${line.cls}`}>{line.text}</div>}
          {p.address && <div className="text-sm text-stone-500">{p.address}</div>}
          {p.notes && <div className="mt-1 whitespace-pre-wrap text-sm text-stone-600 dark:text-stone-400">{p.notes}</div>}
          <div className="mt-1 flex flex-wrap gap-2">
            {tel && (
              <a href={tel} className="btn-outline min-h-10 px-3 text-sm">
                📞 {p.phone}
              </a>
            )}
            {portal && (
              <a href={portal} target="_blank" rel="noopener noreferrer" className="btn-outline min-h-10 px-3 text-sm">
                Patient portal ↗
              </a>
            )}
          </div>
        </div>
        <div className="flex shrink-0 flex-col">
          <button className="btn-ghost min-h-10 px-2 text-sm" onClick={onEdit}>
            Edit
          </button>
          <button className="btn-ghost min-h-10 px-2 text-sm text-red-600" onClick={onRemove}>
            Remove
          </button>
        </div>
      </div>
    </li>
  );
}

function ProviderForm({ h, onError, onDone, provider }: { h: HealthApi; onError: (e: string | null) => void; onDone: () => void; provider?: Provider }) {
  const [name, setName] = useState(provider?.name ?? "");
  const [kind, setKind] = useState<ProviderKind>(provider?.kind ?? "doctor");
  const [every, setEvery] = useState<string>(provider ? String(provider.checkup_every_months ?? "") : "12");
  const [phone, setPhone] = useState(provider?.phone ?? "");
  const [portal, setPortal] = useState(provider?.portal_url ?? "");
  const [address, setAddress] = useState(provider?.address ?? "");
  const [notes, setNotes] = useState(provider?.notes ?? "");

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return onError("Add the doctor's or office's name.");
    const row = {
      name: name.trim().slice(0, 80),
      kind,
      checkup_every_months: every ? Number(every) : null,
      phone: blank(phone),
      portal_url: blank(portal),
      address: blank(address),
      notes: blank(notes),
    };
    const { error } = provider
      ? await h.supabase.from("health_providers").update(row).eq("id", provider.id)
      : await h.supabase.from("health_providers").insert({ ...row, user_id: h.userId, sort: h.providers.length });
    onError(error?.message ?? null);
    if (error) return;
    onDone();
    await h.sync();
  };

  return (
    <form onSubmit={save} className="grid grid-cols-2 gap-2 rounded-xl bg-stone-50 p-3 dark:bg-stone-950">
      <label className="col-span-2 text-sm">
        Name
        <input className="input mt-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="Dr. Lee, Bright Smiles Dental…" maxLength={80} required />
      </label>
      <label className="text-sm">
        Kind
        <select
          className="input mt-1"
          value={kind}
          onChange={(e) => {
            const k = e.target.value as ProviderKind;
            setKind(k);
            if (!provider) setEvery(String(kindOf(k).checkup ?? ""));
          }}
        >
          {PROVIDER_KINDS.map((k) => (
            <option key={k.id} value={k.id}>
              {k.emoji} {k.label}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        Checkups
        <select className="input mt-1" value={every} onChange={(e) => setEvery(e.target.value)}>
          <option value="">No schedule</option>
          <option value="3">Every 3 months</option>
          <option value="6">Every 6 months</option>
          <option value="12">Every year</option>
          <option value="24">Every 2 years</option>
        </select>
      </label>
      <label className="text-sm">
        Phone
        <input className="input mt-1" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} />
      </label>
      <label className="text-sm">
        Patient portal
        <input className="input mt-1" type="url" inputMode="url" value={portal} onChange={(e) => setPortal(e.target.value)} placeholder="mychart…" maxLength={500} autoCapitalize="off" />
      </label>
      <label className="col-span-2 text-sm">
        Address
        <input className="input mt-1" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={300} />
      </label>
      <label className="col-span-2 text-sm">
        Notes
        <textarea className="input mt-1 min-h-14" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Front desk name, parking, copay…" maxLength={2000} />
      </label>
      <div className="col-span-2 flex gap-2">
        <button type="button" className="btn-ghost flex-1" onClick={onDone}>
          Cancel
        </button>
        <button className="btn-primary flex-[2]">{provider ? "Save" : "Add doctor"}</button>
      </div>
    </form>
  );
}

// ---- Meds ---------------------------------------------------------------------------------------

function MedsTab({ h, onError }: { h: HealthApi; onError: (e: string | null) => void }) {
  const [editing, setEditing] = useState<Med | "new" | null>(null);
  const active = h.meds.filter((m) => m.active);
  const stopped = h.meds.filter((m) => !m.active);

  const take = async (m: Med) => {
    const { error } = await h.supabase.rpc("take_health_med", { p_med: m.id, p_day: h.today });
    onError(error?.message ?? null);
    await h.sync();
  };
  const setActive = async (m: Med, on: boolean) => {
    if (!on) await h.supabase.from("tasks").delete().eq("health_med_id", m.id).in("status", ["todo", "doing"]);
    await h.supabase.from("health_meds").update({ active: on }).eq("id", m.id);
    await h.sync();
  };
  const remove = async (m: Med) => {
    if (!window.confirm(`Delete ${m.name} and its history?`)) return;
    await h.supabase.from("tasks").delete().eq("health_med_id", m.id).in("status", ["todo", "doing"]);
    await h.supabase.from("health_meds").delete().eq("id", m.id);
    await h.sync();
  };

  return (
    <section className="card space-y-2 p-4" aria-label="Meds and vitamins">
      <div className="flex items-center justify-between gap-2">
        <H2>Meds & vitamins</H2>
        {editing === null && (
          <button className="btn-outline min-h-10 px-3 text-sm" onClick={() => setEditing("new")}>
            + Add
          </button>
        )}
      </div>
      {editing === "new" && <MedForm h={h} onError={onError} onDone={() => setEditing(null)} />}
      {active.length === 0 && editing === null && (
        <p className="py-2 text-sm text-stone-500">Add what you take. When a dose is due it shows on Today; check it off there or here. Track your supply to get a refill reminder.</p>
      )}
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {active.map((m) =>
          editing !== "new" && editing?.id === m.id ? (
            <li key={m.id} className="py-3">
              <MedForm h={h} onError={onError} onDone={() => setEditing(null)} med={m} />
            </li>
          ) : (
            <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
              <span className="text-xl" aria-hidden>
                {m.kind === "vitamin" ? "🌿" : "💊"}
              </span>
              <div className="min-w-0 flex-1 basis-40">
                <div className="font-medium">
                  {m.name}
                  {m.dose ? <span className="font-normal text-stone-500"> · {m.dose}</span> : null}
                </div>
                <div className="text-sm text-stone-500">
                  {everyLabel(m.every_days)}
                  {m.last_taken ? ` · last ${prettyDate(m.last_taken, h.today).toLowerCase()}` : ""}
                  {m.last_taken !== h.today && nextDose(m, h.today) > h.today ? ` · next ${prettyDate(nextDose(m, h.today), h.today).toLowerCase()}` : ""}
                </div>
                {m.doses_left != null && (
                  <div className={`text-sm ${lowSupply(m) ? "font-semibold text-amber-700 dark:text-amber-300" : "text-stone-500"}`}>
                    {m.doses_left} left{lowSupply(m) ? " · time to refill" : ""}
                  </div>
                )}
                {m.notes && <div className="text-sm text-stone-500">{m.notes}</div>}
              </div>
              <div className="ml-auto flex items-center gap-1">
                {m.last_taken === h.today ? (
                  <span className="px-2 text-sm font-semibold text-green-700 dark:text-green-400">✓ Taken today</span>
                ) : (
                  <button className={nextDose(m, h.today) <= h.today ? "btn-primary min-h-10 px-3 text-sm" : "btn-outline min-h-10 px-3 text-sm"} onClick={() => take(m)}>
                    Took it
                  </button>
                )}
                <button className="btn-ghost min-h-10 px-2 text-sm" onClick={() => setEditing(m)}>
                  Edit
                </button>
              </div>
            </li>
          ),
        )}
      </ul>
      {stopped.length > 0 && (
        <details className="pt-2">
          <summary className="min-h-10 cursor-pointer content-center text-sm text-stone-500">Stopped ({stopped.length})</summary>
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {stopped.map((m) => (
              <li key={m.id} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1 text-stone-500">
                  {m.name}
                  {m.dose ? ` · ${m.dose}` : ""}
                </span>
                <button className="btn-ghost min-h-10 px-2 text-sm" onClick={() => setActive(m, true)}>
                  Restart
                </button>
                <button className="btn-ghost min-h-10 px-2 text-sm text-red-600" onClick={() => remove(m)}>
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {editing !== null && editing !== "new" && (
        <button className="btn-ghost text-sm text-red-600" onClick={() => setActive(editing, false).then(() => setEditing(null))}>
          Stop taking {editing.name}
        </button>
      )}
    </section>
  );
}

const EVERY = [
  { v: 1, label: "Daily" },
  { v: 2, label: "Every other day" },
  { v: 7, label: "Weekly" },
  { v: 14, label: "Every 2 weeks" },
  { v: 30, label: "Monthly" },
  { v: 90, label: "Every 3 months" },
];

function MedForm({ h, onError, onDone, med }: { h: HealthApi; onError: (e: string | null) => void; onDone: () => void; med?: Med }) {
  const [name, setName] = useState(med?.name ?? "");
  const [dose, setDose] = useState(med?.dose ?? "");
  const [kind, setKind] = useState<"med" | "vitamin">(med?.kind ?? "med");
  const [every, setEvery] = useState(String(med?.every_days ?? 1));
  const [remind, setRemind] = useState(med?.remind ?? true);
  const [left, setLeft] = useState(med?.doses_left == null ? "" : String(med.doses_left));
  const [refill, setRefill] = useState(med?.refill_doses == null ? "" : String(med.refill_doses));
  const [refillAt, setRefillAt] = useState(String(med?.refill_at ?? 5));
  const [notes, setNotes] = useState(med?.notes ?? "");
  const everyOptions = EVERY.some((o) => String(o.v) === every) ? EVERY : [...EVERY, { v: Number(every), label: everyLabel(Number(every)) }];

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return onError("Add the name.");
    const row = {
      name: name.trim().slice(0, 80),
      dose: blank(dose),
      kind,
      every_days: Number(every) || 1,
      remind,
      doses_left: intOrNull(left),
      refill_doses: intOrNull(refill),
      refill_at: intOrNull(refillAt) ?? 5,
      notes: blank(notes),
    };
    const { error } = med ? await h.supabase.from("health_meds").update(row).eq("id", med.id) : await h.supabase.from("health_meds").insert({ ...row, user_id: h.userId });
    onError(error?.message ?? null);
    if (error) return;
    if (med && !remind) await h.supabase.from("tasks").delete().eq("health_med_id", med.id).eq("health_task", "dose").in("status", ["todo", "doing"]);
    onDone();
    await h.sync();
  };

  return (
    <form onSubmit={save} className="grid grid-cols-2 gap-2 rounded-xl bg-stone-50 p-3 dark:bg-stone-950">
      <label className="text-sm">
        Name
        <input className="input mt-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="Vitamin D, Zyrtec…" maxLength={80} required />
      </label>
      <label className="text-sm">
        Dose
        <input className="input mt-1" value={dose} onChange={(e) => setDose(e.target.value)} placeholder="10 mg, 2 pills" maxLength={60} />
      </label>
      <label className="text-sm">
        Kind
        <select className="input mt-1" value={kind} onChange={(e) => setKind(e.target.value as "med" | "vitamin")}>
          <option value="med">💊 Medication</option>
          <option value="vitamin">🌿 Vitamin / supplement</option>
        </select>
      </label>
      <label className="text-sm">
        How often
        <select className="input mt-1" value={every} onChange={(e) => setEvery(e.target.value)}>
          {everyOptions.map((o) => (
            <option key={o.v} value={o.v}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label className="col-span-2 flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" className="h-5 w-5" checked={remind} onChange={(e) => setRemind(e.target.checked)} />
        Put it on Today when it&apos;s due
      </label>
      <label className="text-sm">
        Doses left
        <input className="input mt-1" inputMode="numeric" value={left} onChange={(e) => setLeft(e.target.value)} placeholder="Skip to not track" />
      </label>
      <label className="text-sm">
        A refill gives
        <input className="input mt-1" inputMode="numeric" value={refill} onChange={(e) => setRefill(e.target.value)} placeholder="30" />
      </label>
      <label className="col-span-2 text-sm">
        Remind me to refill at
        <input className="input mt-1" inputMode="numeric" value={refillAt} onChange={(e) => setRefillAt(e.target.value)} />
      </label>
      <label className="col-span-2 text-sm">
        Notes
        <input className="input mt-1" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="With food, prescribed by…" maxLength={1000} />
      </label>
      <div className="col-span-2 flex gap-2">
        <button type="button" className="btn-ghost flex-1" onClick={onDone}>
          Cancel
        </button>
        <button className="btn-primary flex-[2]">{med ? "Save" : "Add"}</button>
      </div>
    </form>
  );
}

// ---- Log ----------------------------------------------------------------------------------------

function LogTab({ h, onError }: { h: HealthApi; onError: (e: string | null) => void }) {
  const [kind, setKind] = useState<LogKind>("symptom");
  const [day, setDay] = useState(h.today);
  const [text, setText] = useState("");
  const [severity, setSeverity] = useState<number | null>(null);
  const [weight, setWeight] = useState("");
  const [sys, setSys] = useState("");
  const [dia, setDia] = useState("");
  const [hr, setHr] = useState("");
  const [temp, setTemp] = useState("");
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(30);

  const ongoing = h.logs.filter((e) => ["symptom", "sick", "injury"].includes(e.kind) && !e.ended_on);
  const list = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return words.length ? h.logs.filter((e) => words.every((w) => `${e.text ?? ""} ${logKindOf(e.kind).label}`.toLowerCase().includes(w))) : h.logs;
  }, [h.logs, q]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const nums = {
      weight_lbs: weight.trim() ? Number(weight) : null,
      bp_sys: intOrNull(sys),
      bp_dia: intOrNull(dia),
      heart_rate: intOrNull(hr),
      temp_f: temp.trim() ? Number(temp) : null,
    };
    const hasNums = Object.values(nums).some((v) => v != null && !Number.isNaN(v));
    if (!text.trim() && !hasNums) return onError("Write what's going on, or add a number.");
    if ((nums.bp_sys == null) !== (nums.bp_dia == null)) return onError("Blood pressure needs both numbers, like 120 / 80.");
    const { error } = await h.supabase.from("health_logs").insert({
      user_id: h.userId,
      day,
      kind,
      text: blank(text),
      severity: ["symptom", "sick", "injury", "mood"].includes(kind) ? severity : null,
      ...nums,
    });
    onError(error ? (/check/.test(error.message) ? "One of the numbers looks off. Check it and try again." : error.message) : null);
    if (error) return;
    setText("");
    setSeverity(null);
    setWeight("");
    setSys("");
    setDia("");
    setHr("");
    setTemp("");
    setDay(h.today);
    h.reload();
  };
  const end = async (e: LogEntry) => {
    await h.supabase.from("health_logs").update({ ended_on: h.today < e.day ? e.day : h.today }).eq("id", e.id);
    h.reload();
  };
  const remove = async (e: LogEntry) => {
    if (!window.confirm("Delete this entry?")) return;
    await h.supabase.from("health_logs").delete().eq("id", e.id);
    h.reload();
  };
  const sevLabel = kind === "mood" ? ["Awful", "Bad", "OK", "Good", "Great"] : ["Mild", "", "Moderate", "", "Severe"];

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="card min-w-0 space-y-3 p-4" aria-label="Add to the log">
        <H2>How are you?</H2>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Kind of entry">
          {LOG_KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              aria-pressed={kind === k.id}
              onClick={() => setKind(k.id)}
              className={`btn min-h-10 px-3 text-sm ${kind === k.id ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300"}`}
            >
              {k.emoji} {k.label}
            </button>
          ))}
        </div>
        <form onSubmit={add} className="space-y-2">
          <textarea
            className="input min-h-20"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={kind === "measure" ? "Optional note (after a run, at the pharmacy…)" : kind === "mood" ? "Slept badly, stressed, great day…" : "Headache behind my eyes, worse in the afternoon…"}
            aria-label="What's going on"
            maxLength={2000}
          />
          {kind !== "measure" && kind !== "note" && (
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label={kind === "mood" ? "Mood" : "How bad"}>
              <span className="mr-1 text-sm text-stone-500">{kind === "mood" ? "Mood" : "How bad"}</span>
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={severity === n}
                  aria-label={`${n}${sevLabel[n - 1] ? ` ${sevLabel[n - 1]}` : ""}`}
                  onClick={() => setSeverity(severity === n ? null : n)}
                  className={`btn h-10 w-10 px-0 text-sm ${severity === n ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "bg-stone-100 dark:bg-stone-800"}`}
                >
                  {n}
                </button>
              ))}
              {severity && <span className="ml-1 text-sm text-stone-500">{sevLabel[severity - 1]}</span>}
            </div>
          )}
          {(kind === "measure" || kind === "sick") && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {kind === "measure" && (
                <label className="text-sm">
                  Weight (lb)
                  <input className="input mt-1" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} />
                </label>
              )}
              {kind === "measure" && (
                <label className="text-sm">
                  Blood pressure
                  <span className="mt-1 flex items-center gap-1">
                    <input className="input min-w-0 px-2" inputMode="numeric" value={sys} onChange={(e) => setSys(e.target.value)} aria-label="Top number" placeholder="120" />
                    <span className="text-stone-400">/</span>
                    <input className="input min-w-0 px-2" inputMode="numeric" value={dia} onChange={(e) => setDia(e.target.value)} aria-label="Bottom number" placeholder="80" />
                  </span>
                </label>
              )}
              {kind === "measure" && (
                <label className="text-sm">
                  Heart rate
                  <input className="input mt-1" inputMode="numeric" value={hr} onChange={(e) => setHr(e.target.value)} placeholder="bpm" />
                </label>
              )}
              <label className="text-sm">
                Temp (°F)
                <input className="input mt-1" inputMode="decimal" value={temp} onChange={(e) => setTemp(e.target.value)} placeholder="98.6" />
              </label>
            </div>
          )}
          <div className="flex items-end gap-2">
            <label className="text-sm">
              Day
              <input className="input mt-1 w-[10rem]" type="date" value={day} max={h.today} onChange={(e) => setDay(e.target.value)} />
            </label>
            <button className="btn-primary ml-auto">Save</button>
          </div>
        </form>
      </section>

      <section className="card min-w-0 space-y-2 p-4" aria-label="Health log">
        {ongoing.length > 0 && (
          <div className="mb-2 space-y-1 rounded-xl bg-amber-50 p-3 dark:bg-amber-950">
            <H2>Still going</H2>
            {ongoing.map((e) => (
              <div key={e.id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 text-sm">
                  {logKindOf(e.kind).emoji} {e.text ?? logKindOf(e.kind).label}
                  <span className="text-stone-500"> · {spanLabel(e.day, h.today) === "today" ? "started today" : `${spanLabel(e.day, h.today)} so far`}</span>
                </span>
                <button className="btn-outline min-h-10 shrink-0 px-3 text-sm" onClick={() => end(e)}>
                  It&apos;s gone
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="flex items-center justify-between gap-2">
          <H2>Log</H2>
        </div>
        {h.logs.length > 5 && <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the log" aria-label="Search the log" />}
        {h.logs.length === 0 && <p className="py-2 text-sm text-stone-500">Nothing yet. Logging when things start makes it easy to tell a doctor “this began 3 weeks ago”.</p>}
        <ul className="divide-y divide-stone-100 dark:divide-stone-800">
          {list.slice(0, shown).map((e) => {
            const nums = measures(e);
            return (
              <li key={e.id} className="flex items-start gap-3 py-2">
                <span className="text-lg" aria-hidden>
                  {logKindOf(e.kind).emoji}
                </span>
                <div className="min-w-0 flex-1">
                  {e.text && <div className="whitespace-pre-wrap">{e.text}</div>}
                  {nums && <div className="tnum font-medium">{nums}</div>}
                  <div className="text-xs text-stone-500">
                    {prettyDate(e.day, h.today)}
                    {e.severity ? ` · ${e.kind === "mood" ? "mood" : "severity"} ${e.severity}/5` : ""}
                    {e.ended_on ? ` · lasted ${spanLabel(e.day, e.ended_on) === "today" ? "a day" : spanLabel(e.day, e.ended_on)}` : ""}
                  </div>
                </div>
                <button className="btn-ghost -my-1.5 h-11 w-11 shrink-0 px-0 text-stone-400" onClick={() => remove(e)} aria-label="Delete entry">
                  ✕
                </button>
              </li>
            );
          })}
        </ul>
        {list.length > shown && (
          <button className="btn-ghost text-sm" onClick={() => setShown(shown + 30)}>
            Show more
          </button>
        )}
      </section>
    </div>
  );
}

// ---- Info card ----------------------------------------------------------------------------------

function CardTab({ h, onError }: { h: HealthApi; onError: (e: string | null) => void }) {
  const empty: HealthInfo = { allergies: null, conditions: null, surgeries: null, blood_type: null, insurance: null, emergency: null, notes: null };
  const info = h.info ?? empty;
  const filled = INFO_FIELDS.some((f) => info[f.key]?.trim());
  const [editing, setEditing] = useState(!filled);
  const [draft, setDraft] = useState<HealthInfo>(info);
  const [copied, setCopied] = useState(false);
  const meds = h.meds.filter((m) => m.active);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const row = Object.fromEntries(INFO_FIELDS.map((f) => [f.key, blank(draft[f.key] ?? "")]));
    const { error } = await h.supabase.from("health_info").upsert({ user_id: h.userId, ...row, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    onError(error?.message ?? null);
    if (error) return;
    setEditing(false);
    h.reload();
  };
  const copy = async () => {
    await navigator.clipboard?.writeText(infoText(info, h.meds, h.name)).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (editing)
    return (
      <form onSubmit={save} className="card space-y-3 p-4" aria-label="Edit info card">
        <H2>Medical info card</H2>
        <p className="text-sm text-stone-500">Fill in what you&apos;d want handy at a doctor&apos;s office or in an emergency. Leave anything blank.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {INFO_FIELDS.map((f) => (
            <label key={f.key} className={`text-sm ${f.short ? "" : "sm:col-span-2"}`}>
              {f.label}
              {f.short ? (
                <input className="input mt-1" value={draft[f.key] ?? ""} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} placeholder={f.hint} maxLength={10} />
              ) : (
                <textarea className="input mt-1 min-h-16" value={draft[f.key] ?? ""} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} placeholder={f.hint} maxLength={2000} />
              )}
            </label>
          ))}
        </div>
        <p className="text-sm text-stone-500">Your current meds come from the Meds tab.</p>
        <div className="flex gap-2">
          {filled && (
            <button type="button" className="btn-ghost flex-1" onClick={() => setEditing(false)}>
              Cancel
            </button>
          )}
          <button className="btn-primary flex-[2]">Save card</button>
        </div>
      </form>
    );

  return (
    <section className="card space-y-4 p-5" aria-label="Medical info card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">🪪 {h.name ? `${h.name}'s medical info` : "Medical info"}</h2>
        <div className="flex gap-2">
          <button className="btn-outline min-h-10 px-3 text-sm" onClick={copy}>
            {copied ? "Copied ✓" : "Copy as text"}
          </button>
          <button
            className="btn-outline min-h-10 px-3 text-sm"
            onClick={() => {
              setDraft(info);
              setEditing(true);
            }}
          >
            Edit
          </button>
        </div>
      </div>
      <dl className="grid gap-4 sm:grid-cols-2">
        {INFO_FIELDS.filter((f) => info[f.key]?.trim()).map((f) => (
          <div key={f.key} className={f.key === "allergies" ? "rounded-xl bg-red-50 p-3 sm:col-span-2 dark:bg-red-950" : f.short ? "" : "sm:col-span-2"}>
            <dt className="text-xs font-semibold uppercase tracking-wide text-stone-500">{f.label}</dt>
            <dd className={`whitespace-pre-wrap ${f.key === "allergies" ? "text-lg font-semibold text-red-800 dark:text-red-200" : "text-lg"}`}>{info[f.key]}</dd>
          </div>
        ))}
        <div className="sm:col-span-2">
          <dt className="text-xs font-semibold uppercase tracking-wide text-stone-500">Medications</dt>
          <dd className="text-lg">{meds.length ? meds.map((m) => m.name + (m.dose ? ` ${m.dose}` : "")).join(", ") : <span className="text-stone-400">None listed</span>}</dd>
        </div>
      </dl>
    </section>
  );
}
