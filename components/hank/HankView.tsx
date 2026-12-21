"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  EVERY_OPTIONS,
  SPECIES,
  STARTER_CHECKLIST,
  STARTER_MEDS,
  petEmoji,
  type Species,
  chargeMatches,
  chargeWindow,
  everyLabel,
  medStatus,
  parseCost,
  parseLbs,
  splitVisits,
  vetCategory,
  vetMoneyState,
  vetYearTotal,
  weightTrend,
  type Charge,
  type PetMed,
  type VetVisit,
  type Weight,
} from "@/lib/hank";
import { money, shortDay } from "@/lib/money";
import { fromTimeInput, prettyDate } from "@/lib/time";
import { PetLog } from "./PetLog";
import { PetShots } from "./PetShots";
import { useHank } from "./useHank";

const H2 = ({ children }: { children: React.ReactNode }) => (
  <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{children}</h2>
);

function AddPet({ h, first, onAdded, onCancel }: { h: H; first: boolean; onAdded: (id: string) => void; onCancel?: () => void }) {
  const [name, setName] = useState(first ? "Hank" : "");
  const [species, setSpecies] = useState<Species>("dog");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="card space-y-3 p-4"
      aria-label="Add a pet"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        setBusy(true);
        setError(await h.setup(name, species, onAdded));
        setBusy(false);
      }}
    >
      {first && (
        <p>
          For each pet: a daily checklist, meds and flea treatment on a schedule, vet visits with costs, and a weight log. Doses, refills
          and vet visits show up on Today as Pet care tasks.
        </p>
      )}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Kind of pet">
        {SPECIES.map((sp) => (
          <button
            type="button"
            key={sp.id}
            aria-pressed={species === sp.id}
            onClick={() => setSpecies(sp.id)}
            className={`min-h-11 rounded-full border px-4 ${species === sp.id ? "border-orange-500 bg-orange-500 text-white" : "border-stone-300 dark:border-stone-700"}`}
          >
            {sp.emoji} {sp.label}
          </button>
        ))}
      </div>
      <label className="block">
        <span className="text-sm text-stone-500">Name</span>
        <input
          className="input mt-1 w-full"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={40}
          aria-label="Pet's name"
          required
        />
      </label>
      <p className="text-sm text-stone-500">
        Starts with: {STARTER_CHECKLIST[species].join(", ")}
        {STARTER_MEDS[species].length ? `; ${STARTER_MEDS[species].map((m) => m.name.toLowerCase()).join(" and ")} every 30 days` : ""}. You
        can change any of it.
      </p>
      <div className="flex gap-2">
        <button className="btn-primary" disabled={busy || !name.trim()}>
          {first ? `Set up ${name.trim() || "your pet"}'s page` : `Add ${name.trim() || "pet"}`}
        </button>
        {onCancel && (
          <button type="button" className="btn-ghost" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
      {error && <p className="text-red-600">{error}</p>}
    </form>
  );
}

function PetSettings({ h, onError, onRemoved, onClose }: Props & { onRemoved: () => void; onClose: () => void }) {
  const pet = h.pet!;
  const [name, setName] = useState(pet.name);
  const [species, setSpecies] = useState<Species>(pet.species ?? "dog");
  const save = async () => {
    const { error } = await h.supabase
      .from("pets")
      .update({ name: name.trim().slice(0, 40) || pet.name, species })
      .eq("id", pet.id);
    onError(error ? (/species/.test(error.message) ? "Run the Pets SQL update in Supabase first." : error.message) : null);
    await h.reload();
    onClose();
  };
  const remove = async () => {
    if (!window.confirm(`Remove ${pet.name}'s page, with its checklist, meds, vet visits and weights? This can't be undone.`)) return;
    // Open tasks for this pet's doses, refills and upcoming vet visits go with it.
    const medIds = h.meds.map((m) => m.id);
    const visitTasks = h.visits.map((v) => v.task_id).filter(Boolean) as string[];
    if (medIds.length) await h.supabase.from("tasks").delete().in("pet_med_id", medIds).in("status", ["todo", "doing"]);
    if (visitTasks.length) await h.supabase.from("tasks").delete().in("id", visitTasks).in("status", ["todo", "doing"]);
    const { error } = await h.supabase.from("pets").delete().eq("id", pet.id);
    onError(error?.message ?? null);
    onRemoved();
    await h.sync();
  };
  return (
    <section className="card space-y-3 p-4" aria-label={`${pet.name} settings`}>
      <label className="block">
        <span className="text-sm text-stone-500">Name</span>
        <input
          className="input mt-1 w-full"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={40}
          aria-label="Rename pet"
        />
      </label>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Kind of pet">
        {SPECIES.map((sp) => (
          <button
            type="button"
            key={sp.id}
            aria-pressed={species === sp.id}
            onClick={() => setSpecies(sp.id)}
            className={`min-h-11 rounded-full border px-4 ${species === sp.id ? "border-orange-500 bg-orange-500 text-white" : "border-stone-300 dark:border-stone-700"}`}
          >
            {sp.emoji} {sp.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" onClick={save}>
          Save
        </button>
        <button className="btn-ghost" onClick={onClose}>
          Cancel
        </button>
        <button className="btn-ghost ml-auto text-red-600" onClick={remove}>
          Remove {pet.name}
        </button>
      </div>
    </section>
  );
}

export function HankView() {
  const router = useRouter();
  const params = useSearchParams();
  const petId = params.get("pet");
  const h = useHank({ full: true, petId });
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [settings, setSettings] = useState(false);
  const pick = (id: string | null) => {
    setAdding(false);
    setSettings(false);
    router.replace(id ? `/pets?pet=${id}` : "/pets", { scroll: false });
  };

  if (!h.loaded) return <div className="mx-auto max-w-3xl text-stone-500">Loading…</div>;

  if (!h.pet) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Pets</h1>
        <AddPet h={h} first onAdded={pick} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <nav className="flex gap-1 overflow-x-auto" aria-label="Pets">
        {h.pets.map((p) => {
          const on = p.id === h.pet!.id;
          return (
            <button
              key={p.id}
              aria-current={on ? "page" : undefined}
              onClick={() => pick(p.id)}
              className={`btn shrink-0 px-4 ${on ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "text-stone-600 dark:text-stone-400"}`}
            >
              {petEmoji(p)} {p.name}
            </button>
          );
        })}
        <button className="btn shrink-0 px-4 text-stone-600 dark:text-stone-400" onClick={() => setAdding(!adding)} aria-expanded={adding}>
          + Add pet
        </button>
      </nav>
      {adding && <AddPet h={h} first={false} onAdded={pick} onCancel={() => setAdding(false)} />}
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">
          {petEmoji(h.pet)} {h.pet.name}
        </h1>
        <div className="flex items-center gap-1">
          <Link href={`/pets/sheet?pet=${h.pet.id}`} className="btn-ghost min-h-10 px-3 text-sm">
            🖨️ Sitter sheet
          </Link>
          <button className="btn-ghost min-h-10 px-3 text-sm" onClick={() => setSettings(!settings)} aria-expanded={settings}>
            {settings ? "Close" : "Edit pet"}
          </button>
        </div>
      </div>
      {settings && <PetSettings h={h} onError={setError} onRemoved={() => pick(null)} onClose={() => setSettings(false)} />}
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        <Checklist h={h} onError={setError} />
        <Meds h={h} onError={setError} />
      </div>
      <PetShots key={`shots-${h.pet.id}`} h={h} onError={setError} />
      <Vet h={h} onError={setError} />
      <Weights h={h} onError={setError} />
      <PetLog key={h.pet.id} h={h} onError={setError} />
    </div>
  );
}

type H = ReturnType<typeof useHank>;
type Props = { h: H; onError: (e: string | null) => void };

function Checklist({ h, onError }: Props) {
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState("");
  const add = async () => {
    const t = label.trim();
    if (!t || !h.pet) return;
    const { error } = await h.supabase
      .from("pet_care_items")
      .insert({ pet_id: h.pet.id, user_id: h.userId, label: t.slice(0, 40), sort: h.items.length });
    onError(error?.message ?? null);
    setLabel("");
    h.reload();
  };
  const remove = async (id: string) => {
    await h.supabase.from("pet_care_items").update({ archived: true }).eq("id", id);
    h.reload();
  };
  return (
    <section className="card p-4" aria-label="Daily checklist">
      <div className="mb-2 flex items-baseline justify-between">
        <H2>Today</H2>
        <button className="btn-ghost px-3 text-sm" onClick={() => setEditing(!editing)}>
          {editing ? "Done" : "Edit"}
        </button>
      </div>
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {h.items.map((i) => {
          const on = h.checked.has(i.id);
          return (
            <li key={i.id} className="flex min-h-14 items-center gap-3">
              <button
                onClick={() => h.toggle(i.id)}
                aria-pressed={on}
                aria-label={`${i.label} ${on ? "done" : "not done"}`}
                className="flex min-h-14 min-w-0 flex-1 items-center gap-3 text-left"
              >
                <span
                  aria-hidden
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-orange-500 bg-orange-500 text-white" : "border-stone-300 dark:border-stone-600"}`}
                >
                  {on && "✓"}
                </span>
                <span className={`min-w-0 flex-1 text-lg ${on ? "text-stone-400 line-through" : ""}`}>{i.label}</span>
              </button>
              {editing && (
                <button className="btn-ghost min-h-10 px-3 text-sm text-red-600" onClick={() => remove(i.id)}>
                  Remove
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {editing && (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <input className="input flex-1" placeholder="Add to the daily list" value={label} onChange={(e) => setLabel(e.target.value)} />
          <button className="btn-outline">Add</button>
        </form>
      )}
    </section>
  );
}

function Meds({ h, onError }: Props) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [every, setEvery] = useState(30);
  const save = async (id: string, patch: Partial<PetMed>) => {
    const { error } = await h.supabase.from("pet_meds").update(patch).eq("id", id);
    onError(error?.message ?? null);
    await h.sync();
  };
  const given = async (m: PetMed) => {
    const { error } = await h.supabase.rpc("give_pet_med", { p_med: m.id, p_day: h.today });
    onError(error?.message ?? null);
    await h.sync();
  };
  const add = async () => {
    if (!name.trim() || !h.pet) return;
    const { error } = await h.supabase
      .from("pet_meds")
      .insert({ pet_id: h.pet.id, user_id: h.userId, name: name.trim().slice(0, 60), every_days: every });
    onError(error?.message ?? null);
    setName("");
    setAdding(false);
    h.reload();
  };
  return (
    <section className="card p-4" aria-label="Meds and preventives">
      <div className="mb-2 flex items-baseline justify-between">
        <H2>Meds & preventives</H2>
        <button className="btn-ghost min-h-11 px-3 text-sm" onClick={() => setAdding(!adding)}>
          {adding ? "Cancel" : "+ Add"}
        </button>
      </div>
      {adding && (
        <form
          className="mb-3 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <input
            className="input min-w-0 flex-1"
            placeholder="e.g. Apoquel"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="Med name"
          />
          <select className="input" value={every} onChange={(e) => setEvery(+e.target.value)} aria-label="How often">
            {EVERY_OPTIONS.map((o) => (
              <option key={o.days} value={o.days}>
                {o.label}
              </option>
            ))}
          </select>
          <button className="btn-primary">Add</button>
        </form>
      )}
      <ul className="space-y-3">
        {h.meds.map((m) => (
          <MedRow
            key={m.id}
            m={m}
            today={h.today}
            onSave={(p) => save(m.id, p)}
            onGiven={() => given(m)}
            onRemove={() => save(m.id, { active: false })}
          />
        ))}
        {h.meds.length === 0 && <li className="text-stone-500">Nothing on a schedule.</li>}
      </ul>
    </section>
  );
}

const TONE = {
  ok: "text-stone-600 dark:text-stone-400",
  soon: "text-amber-700 dark:text-amber-400",
  due: "font-semibold text-red-700 dark:text-red-400",
  unknown: "text-stone-500",
};

function MedRow({
  m,
  today,
  onSave,
  onGiven,
  onRemove,
}: {
  m: PetMed;
  today: string;
  onSave: (p: Partial<PetMed>) => void;
  onGiven: () => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const s = medStatus(m, today);
  const givenToday = m.last_given === today;
  return (
    <li className="rounded-xl border border-stone-200 p-3 dark:border-stone-800">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <div className="font-semibold">{m.name}</div>
          <div className="text-sm">
            <span className="text-stone-500">{everyLabel(m.every_days)} · </span>
            <span className={TONE[s.tone]}>
              {s.tone === "due" ? "⚠ " : ""}
              {s.text}
            </span>
            {m.doses_left !== null && (
              <span className={s.refill ? " font-semibold text-red-700 dark:text-red-400" : " text-stone-500"}>
                {" "}
                · {m.doses_left} left{s.refill ? ": refill" : ""}
              </span>
            )}
          </div>
        </div>
        <button className="btn-outline min-h-10 px-3 text-sm disabled:opacity-50" onClick={onGiven} disabled={givenToday}>
          {givenToday ? "Given ✓" : "Given today"}
        </button>
        <button className="btn-ghost min-h-11 min-w-11 px-2 text-sm" onClick={() => setOpen(!open)} aria-label={`Edit ${m.name}`}>
          ⋯
        </button>
      </div>
      {open && (
        <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
          <label className="col-span-2 sm:col-span-1">
            <span className="text-stone-500">Last given</span>
            <input
              type="date"
              className="input mt-1 w-full"
              defaultValue={m.last_given ?? ""}
              max={today}
              onChange={(e) => e.target.value && onSave({ last_given: e.target.value })}
            />
          </label>
          <label className="col-span-2 sm:col-span-1">
            <span className="text-stone-500">How often</span>
            <select className="input mt-1 w-full" defaultValue={m.every_days} onChange={(e) => onSave({ every_days: +e.target.value })}>
              {[...new Set([...EVERY_OPTIONS.map((o) => o.days), m.every_days])].map((d) => (
                <option key={d} value={d}>
                  {everyLabel(d)}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="text-stone-500">Doses left</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              className="input mt-1 w-full"
              defaultValue={m.doses_left ?? ""}
              placeholder="Not tracking"
              onBlur={(e) => onSave({ doses_left: e.target.value === "" ? null : Math.max(0, Math.round(+e.target.value)) })}
            />
          </label>
          <label>
            <span className="text-stone-500">Doses per refill</span>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              className="input mt-1 w-full"
              defaultValue={m.refill_doses ?? ""}
              placeholder="e.g. 6"
              onBlur={(e) => onSave({ refill_doses: e.target.value === "" ? null : Math.max(1, Math.round(+e.target.value)) })}
            />
          </label>
          <p className="col-span-2 text-stone-500">
            When a dose is due it lands on Today as a Pet care task. With 1 dose left you get a refill task.
          </p>
          <button className="btn-ghost col-span-2 min-h-10 justify-self-start px-3 text-red-600" onClick={onRemove}>
            Remove {m.name}
          </button>
        </div>
      )}
    </li>
  );
}

function Vet({ h, onError }: Props) {
  const [day, setDay] = useState("");
  const [time, setTime] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [cost, setCost] = useState("");
  const [toMoney, setToMoney] = useState(true);
  const [category, setCategory] = useState("");
  const [adding, setAdding] = useState(false);
  const [charges, setCharges] = useState<Charge[]>([]);
  const { upcoming, past } = splitVisits(h.visits, h.today);
  const petName = h.pet?.name ?? "Pet";
  const cat = category.trim() || vetCategory(h.pet?.money_category, h.categories);
  const year = h.today.slice(0, 4);
  const yearTotal = vetYearTotal(h.visits, year);
  const linked = new Set(h.visits.map((v) => v.transaction_id).filter(Boolean) as string[]);

  // Bank charges that could be a visit's bill, so a vet bill is never in Money twice.
  const open = h.moneyOn ? h.visits.filter((v) => Number(v.cost ?? 0) > 0 && vetMoneyState(v) !== "card") : [];
  const amounts = [...new Set(open.map((v) => (-Number(v.cost)).toFixed(2)))].join(",");
  const dates = open.map((v) => v.visit_on).sort();
  const from = dates.length ? chargeWindow(dates[0]).from : "";
  const to = dates.length ? chargeWindow(dates[dates.length - 1]).to : "";
  const supabase = h.supabase;
  useEffect(() => {
    if (!amounts) return;
    let live = true;
    (async () => {
      const { data } = await supabase
        .from("transactions")
        .select("id, posted_on, description, amount, import_key")
        .in("amount", amounts.split(","))
        .gte("posted_on", from)
        .lte("posted_on", to)
        .limit(200);
      if (live) setCharges(((data ?? []) as Charge[]).map((c) => ({ ...c, amount: Number(c.amount) })));
    })();
    return () => {
      live = false;
    };
  }, [supabase, amounts, from, to]);

  const costToMoney = async (visitId: string, category?: string) => {
    const { error } = await h.supabase.rpc("vet_cost_to_money", { p_visit: visitId, p_category: category ?? null });
    if (error) onError(`Saved the visit, but couldn't add it to Money: ${error.message}`);
  };

  const add = async () => {
    if (!day || !reason.trim() || !h.pet) return;
    const amount = parseCost(cost);
    if (amount === undefined) return onError("Enter the cost as a number, like 245.50.");
    let task_id: string | null = null;
    if (day >= h.today) {
      const { data, error } = await h.supabase
        .from("tasks")
        .insert({
          title: `${petName}: vet, ${reason.trim()}`.slice(0, 200),
          area: "dog_care",
          plan_date: day,
          start_at: time ? fromTimeInput(day, time) : null,
          duration_min: 60,
          priority: 1,
          source: "hank",
        })
        .select("id")
        .single();
      if (error) return onError(error.message);
      task_id = data.id;
    }
    const { data: visit, error } = await h.supabase
      .from("pet_vet_visits")
      .insert({
        pet_id: h.pet.id,
        user_id: h.userId,
        visit_on: day,
        reason: reason.trim().slice(0, 200),
        notes: notes.trim() || null,
        task_id,
        cost: amount,
      })
      .select("id")
      .single();
    onError(error?.message ?? null);
    if (visit && amount && h.moneyOn && toMoney) await costToMoney(visit.id, cat);
    setDay("");
    setTime("");
    setReason("");
    setNotes("");
    setCost("");
    setAdding(false);
    await h.sync();
  };
  const remove = async (v: VetVisit) => {
    if (v.task_id) await h.supabase.from("tasks").delete().eq("id", v.task_id).neq("status", "done");
    await h.supabase.from("pet_vet_visits").delete().eq("id", v.id);
    await h.sync();
  };
  const saveNotes = async (v: VetVisit, text: string) => {
    if ((v.notes ?? "") === text.trim()) return;
    await h.supabase
      .from("pet_vet_visits")
      .update({ notes: text.trim() || null })
      .eq("id", v.id);
    h.reload();
  };
  const saveCost = async (v: VetVisit, text: string) => {
    const amount = parseCost(text);
    if (amount === undefined) return onError("Enter the cost as a number, like 245.50.");
    if (amount === (v.cost ?? null)) return;
    const { error } = await h.supabase.from("pet_vet_visits").update({ cost: amount }).eq("id", v.id);
    if (error) return onError(error.message);
    onError(null);
    if (vetMoneyState(v) === "app") await costToMoney(v.id);
    h.reload();
  };
  const addToMoney = async (v: VetVisit) => {
    await costToMoney(v.id, cat);
    h.reload();
  };
  const linkCharge = async (v: VetVisit, c: Charge) => {
    const { error } = await h.supabase.rpc("vet_link_charge", { p_visit: v.id, p_txn: c.id });
    onError(error?.message ?? null);
    h.reload();
  };

  const moneyLine = (v: VetVisit) => {
    const state = vetMoneyState(v);
    const match = h.moneyOn ? chargeMatches(v, charges, linked)[0] : undefined;
    const label = `${v.reason}, ${prettyDate(v.visit_on, h.today)}`;
    return (
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <label className="flex items-center gap-1 text-stone-500">
          <span>$</span>
          <input
            key={`${v.id}:${v.cost ?? ""}`}
            className="tnum min-h-11 w-24 rounded-lg bg-transparent px-1 py-1 outline-none focus:bg-stone-50 dark:focus:bg-stone-900"
            inputMode="decimal"
            defaultValue={v.cost == null ? "" : Number(v.cost).toFixed(2)}
            placeholder="Cost"
            onBlur={(e) => saveCost(v, e.target.value)}
            aria-label={`Cost of ${label}`}
          />
        </label>
        {state === "app" && <span className="text-stone-500">In Money</span>}
        {state === "card" && <span className="text-stone-500">In Money (card charge{v.txn ? `, ${shortDay(v.txn.posted_on)}` : ""})</span>}
        {state === "none" && h.moneyOn && Number(v.cost ?? 0) > 0 && !match && (
          <button className="btn-ghost min-h-9 px-2 text-sm" onClick={() => addToMoney(v)}>
            Add to Money
          </button>
        )}
        {match && (
          <span className="flex flex-wrap items-center gap-x-2 rounded-lg bg-amber-50 px-2 py-1 dark:bg-amber-950/40">
            <span>
              Card charge {shortDay(match.posted_on)}: {match.description} {money(match.amount)}
            </span>
            <button
              className="btn-ghost min-h-9 px-2 text-sm font-medium"
              onClick={() => linkCharge(v, match)}
              aria-label={`Use the card charge for ${label}`}
            >
              {state === "app" ? "Use it instead" : "Use it"}
            </button>
          </span>
        )}
      </div>
    );
  };

  return (
    <section className="card p-4" aria-label="Vet">
      <div className="mb-2 flex items-baseline justify-between">
        <H2>Vet</H2>
        <button className="btn-ghost min-h-11 px-3 text-sm" onClick={() => setAdding(!adding)}>
          {adding ? "Cancel" : "+ Add visit"}
        </button>
      </div>
      {yearTotal.count > 0 && (
        <p className="mb-3 text-stone-600 dark:text-stone-300">
          Vet costs in {year}: <span className="tnum font-semibold">{money(yearTotal.total)}</span> across {yearTotal.count} visit
          {yearTotal.count === 1 ? "" : "s"}
        </p>
      )}
      {adding && (
        <form
          className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <input type="date" className="input" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Visit date" required />
          <input type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time (optional)" />
          <input
            className="input col-span-2"
            placeholder="Reason (annual shots, limping…)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-label="Reason"
            required
          />
          <input
            className="input tnum"
            inputMode="decimal"
            placeholder="Cost (optional)"
            value={cost}
            onChange={(e) => setCost(e.target.value)}
            aria-label="Cost"
          />
          {h.moneyOn && parseCost(cost) ? (
            <div className="col-span-1 flex flex-wrap items-center gap-2 sm:col-span-3">
              <label className="flex min-h-11 items-center gap-2">
                <input type="checkbox" checked={toMoney} onChange={(e) => setToMoney(e.target.checked)} />
                Add to Money as
              </label>
              <input
                className="input w-36"
                list="vet-categories"
                value={category}
                placeholder={cat}
                onChange={(e) => setCategory(e.target.value)}
                disabled={!toMoney}
                aria-label="Money category"
              />
              <datalist id="vet-categories">
                {h.categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
          ) : (
            <span className="col-span-1 sm:col-span-3" />
          )}
          <textarea
            className="input col-span-2 min-h-16 sm:col-span-4"
            placeholder="Notes (optional): what the vet said, next steps"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            aria-label="Notes"
          />
          <button className="btn-primary col-span-2 justify-self-start sm:col-span-4">Save visit</button>
          <p className="col-span-2 text-sm text-stone-500 sm:col-span-4">
            Upcoming visits go on your planner as a Pet care task{time ? " with a reminder before it" : ""}.
            {h.moneyOn &&
              " If the bill is paid by card, the app offers to use that charge once your bank import brings it in, so it isn't counted twice."}
          </p>
        </form>
      )}
      {upcoming.length > 0 && (
        <ul className="mb-3 space-y-2">
          {upcoming.map((v) => (
            <li key={v.id} className="rounded-xl bg-orange-50 px-3 py-2 dark:bg-orange-950/40">
              <div className="flex items-center gap-3">
                <span className="tnum w-28 shrink-0 whitespace-nowrap font-semibold">{prettyDate(v.visit_on, h.today)}</span>
                <span className="min-w-0 flex-1">{v.reason}</span>
                <button className="btn-ghost min-h-10 px-2 text-sm text-red-600" onClick={() => remove(v)}>
                  Cancel
                </button>
              </div>
              {v.visit_on === h.today && moneyLine(v)}
            </li>
          ))}
        </ul>
      )}
      <h3 className="mb-1 text-sm font-medium text-stone-500">History</h3>
      {past.length === 0 ? (
        <p className="text-stone-500">No past visits yet. Add old ones with their date to build the history.</p>
      ) : (
        <ul className="divide-y divide-stone-100 dark:divide-stone-800">
          {past.map((v) => (
            <li key={v.id} className="py-2">
              <div className="flex items-baseline gap-3">
                <span className="tnum w-28 shrink-0 whitespace-nowrap text-stone-500">{prettyDate(v.visit_on, h.today)}</span>
                <span className="flex-1 font-medium">{v.reason}</span>
                <button
                  className="btn-ghost min-h-11 px-2 text-xs text-stone-400"
                  onClick={() => remove(v)}
                  aria-label={`Delete ${v.reason}`}
                >
                  Delete
                </button>
              </div>
              {moneyLine(v)}
              <textarea
                className="mt-1 w-full resize-none rounded-lg bg-transparent px-0 text-sm text-stone-600 outline-none focus:bg-stone-50 dark:text-stone-400 dark:focus:bg-stone-900"
                rows={v.notes ? 2 : 1}
                defaultValue={v.notes ?? ""}
                placeholder="Add notes"
                onBlur={(e) => saveNotes(v, e.target.value)}
                aria-label={`Notes for ${v.reason}`}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Weights({ h, onError }: Props) {
  const [lbs, setLbs] = useState("");
  const [day, setDay] = useState("");
  const w = weightTrend(h.weights);
  const add = async () => {
    const n = parseLbs(lbs);
    if (!n || !h.pet) return onError("Enter a weight in pounds, like 72.5");
    const { error } = await h.supabase
      .from("pet_weights")
      .upsert({ pet_id: h.pet.id, user_id: h.userId, day: day || h.today, lbs: n }, { onConflict: "pet_id,day" });
    onError(error?.message ?? null);
    setLbs("");
    setDay("");
    h.reload();
  };
  return (
    <section className="card p-4" aria-label="Weight">
      <H2>Weight</H2>
      <div className="mt-2 flex flex-wrap items-end gap-x-6 gap-y-3">
        <div>
          <div className="tnum text-4xl font-bold leading-none">{w.last ? `${w.last.lbs} lb` : "–"}</div>
          <div className="mt-1 text-sm text-stone-500">
            {w.last ? prettyDate(w.last.day, h.today) : "No weigh-ins yet"}
            {w.change !== null && w.prev && (
              <>
                {" · "}
                {w.change === 0 ? "no change" : `${w.change > 0 ? "▲ up" : "▼ down"} ${Math.abs(w.change)} lb`} since{" "}
                {prettyDate(w.prev.day, h.today)}
              </>
            )}
          </div>
        </div>
        <form
          className="flex flex-1 flex-wrap justify-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <input
            className="input w-28"
            inputMode="decimal"
            placeholder="lb"
            value={lbs}
            onChange={(e) => setLbs(e.target.value)}
            aria-label="Weight in pounds"
          />
          <input
            type="date"
            className="input w-[9.5rem]"
            value={day}
            max={h.today}
            onChange={(e) => setDay(e.target.value)}
            aria-label="Weigh-in date (default today)"
          />
          <button className="btn-primary">Log</button>
        </form>
      </div>
      {w.sorted.length >= 2 && <WeightChart weights={w.sorted} />}
      {w.sorted.length > 0 && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-stone-500">All weigh-ins</summary>
          <ul className="tnum mt-1">
            {[...w.sorted].reverse().map((x) => (
              <li key={x.id} className="flex justify-between border-t border-stone-100 py-1 dark:border-stone-800">
                <span className="text-stone-500">{prettyDate(x.day, "")}</span>
                <span>{x.lbs} lb</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

/** One series over time: a 2px line with dots, hover/tap a dot for its value. */
function WeightChart({ weights }: { weights: Weight[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 600;
  const H = 140;
  const pad = { l: 40, r: 12, t: 12, b: 22 };
  const vals = weights.map((w) => w.lbs);
  const lo = Math.floor(Math.min(...vals) - 1);
  const hi = Math.ceil(Math.max(...vals) + 1);
  const t0 = Date.parse(weights[0].day);
  const t1 = Date.parse(weights.at(-1)!.day);
  const x = (d: string) => pad.l + ((Date.parse(d) - t0) / Math.max(1, t1 - t0)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - lo) / Math.max(1, hi - lo)) * (H - pad.t - pad.b);
  const pts = weights.map((w) => `${x(w.day)},${y(w.lbs)}`).join(" ");
  const tip = hover !== null ? weights[hover] : null;
  return (
    <div className="mt-3">
      <div className="h-5 text-sm text-stone-600 dark:text-stone-400" aria-live="polite">
        {tip ? `${prettyDate(tip.day, "")}: ${tip.lbs} lb` : ""}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full text-stone-700 dark:text-stone-300" role="img" aria-label="Weight over time">
        {[lo, hi].map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className="stroke-stone-200 dark:stroke-stone-800" strokeWidth={1} />
            <text x={pad.l - 6} y={y(v) + 4} textAnchor="end" className="fill-stone-500 text-[11px]">
              {v}
            </text>
          </g>
        ))}
        <text x={pad.l} y={H - 4} className="fill-stone-500 text-[11px]">
          {prettyDate(weights[0].day, "")}
        </text>
        <text x={W - pad.r} y={H - 4} textAnchor="end" className="fill-stone-500 text-[11px]">
          {prettyDate(weights.at(-1)!.day, "")}
        </text>
        <polyline points={pts} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" />
        {weights.map((w, i) => (
          <g key={w.id}>
            <circle
              cx={x(w.day)}
              cy={y(w.lbs)}
              r={hover === i ? 6 : 4}
              fill="currentColor"
              className="stroke-white dark:stroke-stone-900"
              strokeWidth={2}
            />
            <circle
              cx={x(w.day)}
              cy={y(w.lbs)}
              r={16}
              fill="transparent"
              onPointerEnter={() => setHover(i)}
              onPointerLeave={() => setHover(null)}
              onClick={() => setHover(i)}
            >
              <title>{`${w.day}: ${w.lbs} lb`}</title>
            </circle>
          </g>
        ))}
      </svg>
    </div>
  );
}
