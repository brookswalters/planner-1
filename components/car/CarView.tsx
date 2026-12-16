"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import {
  LOG_KINDS,
  STARTER_ITEMS,
  carTitle,
  costSummary,
  everyLabel,
  itemState,
  logKindOf,
  milesNow,
  type Car,
  type CarItem,
  type CarLog,
  type CarLogKind,
} from "@/lib/car";
import { daysBetween, prettyDate } from "@/lib/time";
import { ReceiptImportButton } from "./ReceiptImport";
import { useCar, type CarApi } from "./useCar";

type OnError = (e: string | null) => void;
const H2 = ({ children }: { children: ReactNode }) => <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{children}</h2>;
const intOrNull = (s: string) => (s.trim() === "" || Number.isNaN(Number(s.replace(/,/g, ""))) ? null : Math.round(Number(s.replace(/,/g, ""))));
const moneyOrNull = (s: string) => (s.trim() === "" || Number.isNaN(Number(s.replace(/[$,]/g, ""))) ? null : Math.round(Number(s.replace(/[$,]/g, "")) * 100) / 100);
const mi = (n: number) => n.toLocaleString("en-US");
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
const STATE_STYLE: Record<string, string> = {
  due: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  soon: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  ok: "bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300",
  unknown: "bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400",
};
const STATE_WORD: Record<string, string> = { due: "Due", soon: "Soon", ok: "OK", unknown: "Not started" };

export function CarView() {
  const c = useCar();
  const [pick, setPick] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!c.loaded) return <p className="text-stone-500">Loading…</p>;
  if (!c.ready)
    return (
      <div className="mx-auto max-w-xl space-y-3">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Car</h1>
        <p className="card p-4 text-stone-600 dark:text-stone-400">
          Car needs one database update: run <code>supabase/migrations/20270109000000_car.sql</code> in the Supabase SQL editor, then reload.
        </p>
      </div>
    );

  const car = c.cars.find((x) => x.id === pick) ?? c.cars[0];
  const showAdd = adding || !car;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <header>
        <div className="flex items-baseline justify-between gap-2">
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Car</h1>
          <Link href="/home" className="text-sm text-stone-500 underline-offset-2 hover:underline">
            Home →
          </Link>
        </div>
        <p className="mt-1 text-xs text-stone-400">Private to you. Never sent to Claude or shared.</p>
      </header>

      {c.cars.length > 0 && (
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Cars">
          {c.cars.length > 1 &&
            c.cars.map((x) => (
              <button
                key={x.id}
                role="tab"
                aria-selected={x.id === car?.id && !adding}
                onClick={() => (setPick(x.id), setAdding(false))}
                className={`btn shrink-0 px-4 ${x.id === car?.id && !adding ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "text-stone-600 dark:text-stone-400"}`}
              >
                🚗 {x.name}
              </button>
            ))}
          {!adding && (
            <button className="btn-ghost px-3 text-sm" onClick={() => setAdding(true)}>
              + Add car
            </button>
          )}
        </div>
      )}
      {err && (
        <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {err}
        </p>
      )}
      {showAdd ? (
        <AddCar
          c={c}
          onError={setErr}
          onCancel={c.cars.length ? () => setAdding(false) : undefined}
          onDone={(id) => {
            setPick(id);
            setAdding(false);
          }}
        />
      ) : (
        <CarPage key={car.id} c={c} car={car} onError={setErr} />
      )}
    </div>
  );
}

// ---- Add a car ---------------------------------------------------------------------------------

function AddCar({ c, onError, onCancel, onDone }: { c: CarApi; onError: OnError; onCancel?: () => void; onDone: (id: string) => void }) {
  const [name, setName] = useState("");
  const [year, setYear] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [miles, setMiles] = useState("");
  const [perMonth, setPerMonth] = useState("1000");
  const [starter, setStarter] = useState(true);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const label = name.trim() || [make.trim(), model.trim()].filter(Boolean).join(" ");
    if (!label || busy) return;
    setBusy(true);
    const m = intOrNull(miles);
    const { data, error } = await c.supabase
      .from("cars")
      .insert({
        user_id: c.userId,
        name: label.slice(0, 60),
        year: intOrNull(year),
        make: make.trim() || null,
        model: model.trim() || null,
        miles: m,
        miles_on: m == null ? null : c.today,
        miles_per_month: intOrNull(perMonth) ?? 1000,
        sort: c.cars.length,
      })
      .select("id")
      .single();
    onError(error?.message ?? null);
    if (data && starter)
      // Starting points: time schedules count from today; mileage ones from today's miles.
      await c.supabase.from("car_items").insert(
        STARTER_ITEMS.map((s, i) => ({ ...s, user_id: c.userId, car_id: data.id, sort: i, last_done: c.today, last_miles: s.every_miles && m != null ? m : null })),
      );
    setBusy(false);
    if (data) {
      await c.sync();
      onDone(data.id);
    }
  };

  return (
    <form
      className="card space-y-3 p-4"
      aria-label="Add a car"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <H2>{c.cars.length ? "Add a car" : "Add your car"}</H2>
      <p className="text-sm text-stone-500">Maintenance that comes due (by miles or by time), registration, inspection and insurance renewals show up on Today.</p>
      <div className="grid gap-3 sm:grid-cols-[6rem_1fr_1fr]">
        <label className="block text-sm">
          <span className="text-stone-500">Year</span>
          <input className="input tnum mt-1" inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value)} placeholder="2019" maxLength={4} />
        </label>
        <label className="block text-sm">
          <span className="text-stone-500">Make</span>
          <input className="input mt-1" value={make} onChange={(e) => setMake(e.target.value)} placeholder="Honda" maxLength={40} />
        </label>
        <label className="block text-sm">
          <span className="text-stone-500">Model</span>
          <input className="input mt-1" value={model} onChange={(e) => setModel(e.target.value)} placeholder="Civic" maxLength={40} />
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-sm">
          <span className="text-stone-500">Nickname (optional)</span>
          <input className="input mt-1" value={name} onChange={(e) => setName(e.target.value)} placeholder={[make, model].filter(Boolean).join(" ") || "Civic"} maxLength={60} />
        </label>
        <label className="block text-sm">
          <span className="text-stone-500">Miles on it now</span>
          <input className="input tnum mt-1" inputMode="numeric" value={miles} onChange={(e) => setMiles(e.target.value)} placeholder="42,000" />
        </label>
        <label className="block text-sm">
          <span className="text-stone-500">Miles a month (about)</span>
          <input className="input tnum mt-1" inputMode="numeric" value={perMonth} onChange={(e) => setPerMonth(e.target.value)} />
        </label>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5 h-5 w-5" checked={starter} onChange={(e) => setStarter(e.target.checked)} />
        <span>
          Add the usual maintenance (oil change, tire rotation, filters, wipers, brake check), counting from today. You can change any of it.
        </span>
      </label>
      <div className="flex gap-2">
        <button className="btn-primary px-4" disabled={busy || !(name.trim() || make.trim() || model.trim())}>
          Add car
        </button>
        {onCancel && (
          <button type="button" className="btn-ghost px-3" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

// ---- One car -----------------------------------------------------------------------------------

function CarPage({ c, car, onError }: { c: CarApi; car: Car; onError: OnError }) {
  const [editingMiles, setEditingMiles] = useState(false);
  const [settings, setSettings] = useState(false);
  const now = milesNow(car, c.today);
  const items = c.items.filter((i) => i.car_id === car.id);
  const logs = c.logs.filter((l) => l.car_id === car.id);
  const states = items.map((i) => ({ i, s: itemState(i, car, c.today) }));
  const due = states.filter((x) => x.s.state === "due").length;

  const patchCar = async (fields: Partial<Car>) => {
    c.setData((d) => ({ ...d, cars: d.cars.map((x) => (x.id === car.id ? { ...x, ...fields } : x)) }));
    const { error } = await c.supabase.from("cars").update(fields).eq("id", car.id);
    onError(error?.message ?? null);
  };
  const setMiles = async (m: number) => {
    await patchCar({ miles: m, miles_on: c.today });
    await c.sync();
  };

  return (
    <div className="space-y-4">
      <section className="card space-y-1 p-4" aria-label={car.name}>
        <div className="flex items-baseline justify-between gap-x-3">
          <h2 className="min-w-0 truncate text-lg font-semibold">
            🚗 {carTitle(car)}
            {![carTitle(car), [car.make, car.model].filter(Boolean).join(" ")].includes(car.name) && (
              <span className="ml-2 text-sm font-normal text-stone-500">“{car.name}”</span>
            )}
          </h2>
          <button className="btn-ghost -mr-2 min-h-9 shrink-0 px-2 text-sm" onClick={() => setSettings(!settings)} aria-expanded={settings}>
            {settings ? "Close" : "Edit car"}
          </button>
        </div>
        {editingMiles ? (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const m = intOrNull(new FormData(e.currentTarget).get("miles") as string);
              if (m != null) void setMiles(m);
              setEditingMiles(false);
            }}
          >
            <label className="text-sm text-stone-500" htmlFor="odometer">
              Odometer
            </label>
            <input id="odometer" name="miles" className="input tnum w-32" inputMode="numeric" defaultValue={now ?? ""} autoFocus placeholder="miles" />
            <button className="btn-primary min-h-10 px-3 text-sm">Save</button>
            <button type="button" className="btn-ghost min-h-10 px-2 text-sm" onClick={() => setEditingMiles(false)}>
              Cancel
            </button>
          </form>
        ) : (
          <p className="text-sm text-stone-600 dark:text-stone-400">
            {now != null ? (
              <>
                <span className="tnum font-medium">~{mi(now)} mi</span>
                {car.miles_on && car.miles_on !== c.today ? ` (estimated; you entered ${mi(car.miles!)} ${prettyDate(car.miles_on, c.today).toLowerCase()})` : ""}
              </>
            ) : (
              "No odometer reading yet"
            )}
            {" · "}
            <button className="underline underline-offset-2" onClick={() => setEditingMiles(true)}>
              Update miles
            </button>
            {due ? <span className="ml-1 font-medium text-red-700 dark:text-red-400"> · {due} due</span> : null}
          </p>
        )}
        {settings && <CarSettings c={c} car={car} onError={onError} patchCar={patchCar} />}
        {!settings && <ReceiptImportButton c={c} car={car} />}
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <Maintenance c={c} car={car} states={states} onError={onError} />
        <Renewals c={c} car={car} patchCar={patchCar} />
        <CostLog c={c} car={car} logs={logs} onError={onError} />
        <Bills c={c} />
      </div>
    </div>
  );
}

function CarSettings({ c, car, onError, patchCar }: { c: CarApi; car: Car; onError: OnError; patchCar: (f: Partial<Car>) => Promise<void> }) {
  const remove = async () => {
    if (!window.confirm(`Delete ${car.name} with its maintenance and log? This can't be undone.`)) return;
    const { error } = await c.supabase.from("cars").delete().eq("id", car.id);
    onError(error?.message ?? null);
    await c.sync();
  };
  const text = (k: "name" | "make" | "model", v: string) => {
    const t = v.trim() || null;
    if (k === "name" && !t) return;
    if (t !== car[k]) void patchCar({ [k]: t } as Partial<Car>);
  };
  return (
    <div className="mt-2 grid gap-3 border-t border-stone-100 pt-3 sm:grid-cols-3 dark:border-stone-800">
      <label className="block text-sm">
        <span className="text-stone-500">Nickname</span>
        <input className="input mt-1" defaultValue={car.name} maxLength={60} onBlur={(e) => text("name", e.target.value)} />
      </label>
      <label className="block text-sm">
        <span className="text-stone-500">Make</span>
        <input className="input mt-1" defaultValue={car.make ?? ""} maxLength={40} onBlur={(e) => text("make", e.target.value)} />
      </label>
      <label className="block text-sm">
        <span className="text-stone-500">Model</span>
        <input className="input mt-1" defaultValue={car.model ?? ""} maxLength={40} onBlur={(e) => text("model", e.target.value)} />
      </label>
      <label className="block text-sm">
        <span className="text-stone-500">Year</span>
        <input className="input tnum mt-1" inputMode="numeric" defaultValue={car.year ?? ""} maxLength={4} onBlur={(e) => intOrNull(e.target.value) !== car.year && patchCar({ year: intOrNull(e.target.value) })} />
      </label>
      <label className="block text-sm">
        <span className="text-stone-500">Miles a month (about)</span>
        <input
          className="input tnum mt-1"
          inputMode="numeric"
          defaultValue={car.miles_per_month}
          onBlur={async (e) => {
            const v = intOrNull(e.target.value);
            if (v != null && v !== car.miles_per_month) {
              await patchCar({ miles_per_month: Math.max(0, Math.min(20000, v)) });
              await c.sync();
            }
          }}
        />
      </label>
      <div className="flex items-end">
        <button className="btn-ghost text-sm text-red-600" onClick={remove}>
          Delete car
        </button>
      </div>
    </div>
  );
}

// ---- Maintenance -------------------------------------------------------------------------------

function Maintenance({ c, car, states, onError }: { c: CarApi; car: Car; states: { i: CarItem; s: ReturnType<typeof itemState> }[]; onError: OnError }) {
  const [doing, setDoing] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const order = { due: 0, soon: 1, unknown: 2, ok: 3 };
  const sorted = [...states].sort((a, b) => order[a.s.state] - order[b.s.state] || a.i.sort - b.i.sort);

  return (
    <section className="card min-w-0 space-y-2 p-4" aria-label="Maintenance">
      <div className="flex items-center justify-between gap-2">
        <H2>Maintenance</H2>
        {editing !== "new" && (
          <button className="btn-outline min-h-10 px-3 text-sm" onClick={() => setEditing("new")}>
            + Add
          </button>
        )}
      </div>
      {editing === "new" && <ItemForm c={c} car={car} onError={onError} onDone={() => setEditing(null)} />}
      {states.length === 0 && editing !== "new" && <p className="text-sm text-stone-500">Nothing tracked yet. Add an oil change to start.</p>}
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {sorted.map(({ i, s }) =>
          editing === i.id ? (
            <li key={i.id} className="py-3">
              <ItemForm c={c} car={car} item={i} onError={onError} onDone={() => setEditing(null)} />
            </li>
          ) : (
            <li key={i.id} className="py-2.5">
              <div className="flex items-start gap-2">
                <button className="min-w-0 flex-1 text-left" onClick={() => setEditing(i.id)} aria-label={`Edit ${i.name}`}>
                  <span className="block truncate font-medium">{i.name}</span>
                  <span className="block truncate text-sm text-stone-500">
                    {everyLabel(i)}
                    {i.last_done ? (i.last_done === c.today ? " · done today" : ` · last ${prettyDate(i.last_done, c.today)}`) : ""}
                  </span>
                </button>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${STATE_STYLE[s.state]}`}>{STATE_WORD[s.state]}</span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className={`text-sm ${s.state === "due" ? "font-medium text-red-700 dark:text-red-400" : "text-stone-500"}`}>{s.label}</span>
                {doing !== i.id && (
                  <button className="btn-outline min-h-9 shrink-0 px-3 text-sm" onClick={() => setDoing(i.id)} aria-label={`Mark ${i.name} done`}>
                    Done
                  </button>
                )}
              </div>
              {doing === i.id && <DoneForm c={c} car={car} item={i} onError={onError} onClose={() => setDoing(null)} />}
            </li>
          ),
        )}
      </ul>
    </section>
  );
}

/** Mark a job done: the miles (today's guess, or what the odometer says) and what it cost. */
function DoneForm({ c, car, item, onError, onClose }: { c: CarApi; car: Car; item: CarItem; onError: OnError; onClose: () => void }) {
  const guess = milesNow(car, c.today);
  const [miles, setMiles] = useState(guess != null ? String(guess) : "");
  const [cost, setCost] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (busy) return;
    setBusy(true);
    const m = intOrNull(miles);
    const price = moneyOrNull(cost);
    // A real reading resets the estimate, so the trigger (or this page) records exactly these miles.
    if (m != null && m !== guess) await c.supabase.from("cars").update({ miles: m, miles_on: c.today }).eq("id", car.id);
    const { data: open } = await c.supabase.from("tasks").select("id").eq("car_item_id", item.id).in("status", ["todo", "doing"]).limit(1);
    if (open?.length) {
      // Finishing the Today task does the rest (marks the job, logs it); then add the cost to that log.
      await c.supabase.from("tasks").update({ status: "done", completed_at: new Date().toISOString() }).eq("id", open[0].id);
      if (price != null) {
        const { data: log } = await c.supabase.from("car_logs").select("id").eq("item_id", item.id).eq("day", c.today).order("created_at", { ascending: false }).limit(1);
        if (log?.length) await c.supabase.from("car_logs").update({ cost: price }).eq("id", log[0].id);
      }
    } else {
      const done = m ?? guess;
      const a = await c.supabase.from("car_items").update({ last_done: c.today, last_miles: done ?? item.last_miles }).eq("id", item.id);
      const b = await c.supabase.from("car_logs").insert({ user_id: c.userId, car_id: car.id, item_id: item.id, day: c.today, kind: "service", title: item.name, miles: done, cost: price });
      onError(a.error?.message ?? b.error?.message ?? null);
    }
    setBusy(false);
    onClose();
    await c.sync();
  };

  return (
    <form
      className="mt-2 flex flex-wrap items-end gap-2 rounded-xl bg-stone-50 p-2 dark:bg-stone-950"
      aria-label={`${item.name} done`}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label className="block text-sm">
        <span className="text-stone-500">Miles</span>
        <input className="input tnum mt-1 w-28" inputMode="numeric" value={miles} onChange={(e) => setMiles(e.target.value)} />
      </label>
      <label className="block text-sm">
        <span className="text-stone-500">Cost</span>
        <input className="input tnum mt-1 w-24" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="$" />
      </label>
      <button className="btn-primary min-h-10 px-3 text-sm" disabled={busy}>
        Save
      </button>
      <button type="button" className="btn-ghost min-h-10 px-2 text-sm" onClick={onClose}>
        Cancel
      </button>
    </form>
  );
}

function ItemForm({ c, car, item, onError, onDone }: { c: CarApi; car: Car; item?: CarItem; onError: OnError; onDone: () => void }) {
  const [name, setName] = useState(item?.name ?? "");
  const [everyMiles, setEveryMiles] = useState(item?.every_miles != null ? String(item.every_miles) : "");
  const [everyMonths, setEveryMonths] = useState(item?.every_months != null ? String(item.every_months) : "");
  const [lastDone, setLastDone] = useState(item?.last_done ?? "");
  const [lastMiles, setLastMiles] = useState(item?.last_miles != null ? String(item.last_miles) : "");
  const [busy, setBusy] = useState(false);
  const em = intOrNull(everyMiles);
  const eo = intOrNull(everyMonths);
  const valid = name.trim() && (em || eo);

  const save = async () => {
    if (!valid || busy) return;
    setBusy(true);
    const row = { name: name.trim().slice(0, 60), every_miles: em, every_months: eo, last_done: lastDone || null, last_miles: intOrNull(lastMiles) };
    const { error } = item
      ? await c.supabase.from("car_items").update(row).eq("id", item.id)
      : await c.supabase.from("car_items").insert({ ...row, user_id: c.userId, car_id: car.id, sort: c.items.filter((i) => i.car_id === car.id).length });
    onError(error?.message ?? null);
    if (!error) {
      // A changed schedule: drop an open task so it's remade only if it's still due.
      if (item) await c.supabase.from("tasks").delete().eq("car_item_id", item.id).in("status", ["todo", "doing"]);
      await c.sync();
      onDone();
    }
    setBusy(false);
  };
  const remove = async () => {
    if (!item || !window.confirm(`Stop tracking ${item.name}? Its log entries stay.`)) return;
    const { error } = await c.supabase.from("car_items").delete().eq("id", item.id);
    onError(error?.message ?? null);
    await c.sync();
    onDone();
  };

  return (
    <form
      className="space-y-3 rounded-xl border border-stone-200 p-3 dark:border-stone-800"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label className="block text-sm">
        <span className="text-stone-500">What</span>
        <input className="input mt-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="Oil change" maxLength={60} required />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm">
          <span className="text-stone-500">Every … miles</span>
          <input className="input tnum mt-1" inputMode="numeric" value={everyMiles} onChange={(e) => setEveryMiles(e.target.value)} placeholder="5000" />
        </label>
        <label className="block text-sm">
          <span className="text-stone-500">or every … months</span>
          <input className="input tnum mt-1" inputMode="numeric" value={everyMonths} onChange={(e) => setEveryMonths(e.target.value)} placeholder="6" />
        </label>
        <label className="block text-sm">
          <span className="text-stone-500">Last done</span>
          <input type="date" className="input mt-1" value={lastDone} max={c.today} onChange={(e) => setLastDone(e.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="text-stone-500">At … miles</span>
          <input className="input tnum mt-1" inputMode="numeric" value={lastMiles} onChange={(e) => setLastMiles(e.target.value)} />
        </label>
      </div>
      {!em && !eo && name.trim() && <p className="text-sm text-amber-700 dark:text-amber-400">Add miles, months, or both.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primary px-4" disabled={!valid || busy}>
          {item ? "Save" : "Add"}
        </button>
        <button type="button" className="btn-ghost px-3" onClick={onDone}>
          Cancel
        </button>
        {item && (
          <button type="button" className="btn-ghost ml-auto px-3 text-sm text-red-600" onClick={remove}>
            Delete
          </button>
        )}
      </div>
    </form>
  );
}

// ---- Renewals ----------------------------------------------------------------------------------

function Renewals({ c, car, patchCar }: { c: CarApi; car: Car; patchCar: (f: Partial<Car>) => Promise<void> }) {
  const rows: { key: "registration_due" | "inspection_due" | "insurance_renews"; label: string; emoji: string }[] = [
    { key: "registration_due", label: "Registration", emoji: "🪪" },
    { key: "inspection_due", label: "Inspection", emoji: "🔍" },
    { key: "insurance_renews", label: "Insurance renews", emoji: "🛡️" },
  ];
  const set = async (key: (typeof rows)[number]["key"], v: string) => {
    if ((car[key] ?? "") === v) return;
    await patchCar({ [key]: v || null } as Partial<Car>);
    // A moved date: drop the open reminder so it's remade only if it's still close.
    const kind = key === "registration_due" ? "registration" : key === "inspection_due" ? "inspection" : "insurance";
    await c.supabase.from("tasks").delete().eq("car_id", car.id).eq("car_task", kind).in("status", ["todo", "doing"]);
    await c.sync();
  };
  return (
    <section className="card min-w-0 space-y-2 p-4" aria-label="Renewals">
      <H2>Renewals</H2>
      <p className="text-sm text-stone-500">A reminder lands on Today two weeks before. Checking it off moves the date to next time.</p>
      <ul className="space-y-2">
        {rows.map((r) => {
          const d = car[r.key];
          const days = d ? daysBetween(c.today, d) : null;
          return (
            <li key={r.key} className="flex flex-wrap items-center gap-2">
              <label className="min-w-0 flex-1 text-sm" htmlFor={`renew-${r.key}`}>
                <span aria-hidden>{r.emoji}</span> {r.label}
                {days != null && (
                  <span className={`ml-1 ${days < 0 ? "text-red-700 dark:text-red-400" : days <= 14 ? "text-amber-700 dark:text-amber-400" : "text-stone-500"}`}>
                    · {days < 0 ? `${-days} days late` : days === 0 ? "today" : `in ${days} days`}
                  </span>
                )}
              </label>
              <input id={`renew-${r.key}`} type="date" className="input w-auto" value={d ?? ""} onChange={(e) => set(r.key, e.target.value)} />
            </li>
          );
        })}
      </ul>
      <label className="flex items-center gap-2 text-sm text-stone-500">
        Insurance term
        <select className="input w-auto py-1" value={car.insurance_months} onChange={(e) => patchCar({ insurance_months: Number(e.target.value) })} aria-label="Insurance term">
          {[1, 3, 6, 12].map((n) => (
            <option key={n} value={n}>
              {n === 12 ? "1 year" : `${n} month${n === 1 ? "" : "s"}`}
            </option>
          ))}
        </select>
      </label>
    </section>
  );
}

// ---- Costs & log -------------------------------------------------------------------------------

function CostLog({ c, car, logs, onError }: { c: CarApi; car: Car; logs: CarLog[]; onError: OnError }) {
  const [adding, setAdding] = useState(false);
  const [shown, setShown] = useState(8);
  const s = costSummary(logs, c.today);

  const add = async (form: FormData) => {
    const title = String(form.get("title") ?? "").trim();
    const kind = String(form.get("kind")) as CarLogKind;
    if (!title && kind !== "gas") return;
    const day = String(form.get("day") || c.today);
    const miles = intOrNull(String(form.get("miles") ?? ""));
    const { error } = await c.supabase.from("car_logs").insert({
      user_id: c.userId,
      car_id: car.id,
      day,
      kind,
      title: (title || logKindOf(kind).label).slice(0, 120),
      cost: moneyOrNull(String(form.get("cost") ?? "")),
      miles,
    });
    onError(error?.message ?? null);
    // A newer odometer reading updates the car.
    if (!error && miles != null && (car.miles == null || (car.miles_on ?? "") <= day)) await c.supabase.from("cars").update({ miles, miles_on: day }).eq("id", car.id);
    setAdding(false);
    await c.sync();
  };
  const remove = async (l: CarLog) => {
    if (!window.confirm(`Remove “${l.title}” from ${prettyDate(l.day, c.today)}?`)) return;
    await c.supabase.from("car_logs").delete().eq("id", l.id);
    await c.reload();
  };

  return (
    <section className="card min-w-0 space-y-2 p-4" aria-label="Costs and log">
      <div className="flex items-center justify-between gap-2">
        <H2>Costs &amp; log</H2>
        {!adding && (
          <button className="btn-outline min-h-10 px-3 text-sm" onClick={() => setAdding(true)}>
            + Log
          </button>
        )}
      </div>
      <p className="text-sm">
        <span className="tnum font-semibold">{usd(s.year)}</span> <span className="text-stone-500">this year · {usd(s.last12)} last 12 months</span>
      </p>
      {s.byKind.size > 0 && (
        <p className="text-xs text-stone-500">
          {[...s.byKind]
            .sort((a, b) => b[1] - a[1])
            .map(([k, v]) => `${logKindOf(k).emoji} ${logKindOf(k).label} ${usd(v)}`)
            .join(" · ")}
        </p>
      )}
      {adding && (
        <form
          className="space-y-2 rounded-xl border border-stone-200 p-3 dark:border-stone-800"
          aria-label="Log an expense"
          onSubmit={(e) => {
            e.preventDefault();
            void add(new FormData(e.currentTarget));
          }}
        >
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-sm">
              <span className="text-stone-500">Type</span>
              <select name="kind" className="input mt-1" defaultValue="repair">
                {LOG_KINDS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.emoji} {k.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-stone-500">Day</span>
              <input name="day" type="date" className="input mt-1" defaultValue={c.today} max={c.today} />
            </label>
          </div>
          <label className="block text-sm">
            <span className="text-stone-500">What</span>
            <input name="title" className="input mt-1" placeholder="New battery" maxLength={120} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-sm">
              <span className="text-stone-500">Cost</span>
              <input name="cost" className="input tnum mt-1" inputMode="decimal" placeholder="$" />
            </label>
            <label className="block text-sm">
              <span className="text-stone-500">Odometer (optional)</span>
              <input name="miles" className="input tnum mt-1" inputMode="numeric" />
            </label>
          </div>
          <div className="flex gap-2">
            <button className="btn-primary px-4">Save</button>
            <button type="button" className="btn-ghost px-3" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {logs.length === 0 && !adding && <p className="text-sm text-stone-500">Repairs, gas, washes and fees you log show up here with what they cost.</p>}
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {logs.slice(0, shown).map((l) => (
          <li key={l.id} className="flex items-start gap-2 py-2">
            <span aria-hidden>{logKindOf(l.kind).emoji}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate">{l.title}</span>
              <span className="block truncate text-sm text-stone-500">
                {prettyDate(l.day, c.today)}
                {l.miles != null ? ` · ${mi(l.miles)} mi` : ""}
              </span>
            </span>
            {l.cost != null && <span className="tnum shrink-0 text-sm">{usd(l.cost)}</span>}
            <button className="btn-ghost -my-1.5 h-10 w-10 shrink-0 px-0 text-stone-400" onClick={() => remove(l)} aria-label={`Remove ${l.title}`}>
              ✕
            </button>
          </li>
        ))}
      </ul>
      {logs.length > shown && (
        <button className="btn-ghost text-sm" onClick={() => setShown(shown + 20)}>
          Show more ({logs.length - shown})
        </button>
      )}
    </section>
  );
}

function Bills({ c }: { c: CarApi }) {
  const total = c.bills.reduce((n, b) => n + (b.share ?? b.amount), 0);
  return (
    <section className="card min-w-0 space-y-2 p-4" aria-label="Monthly bills">
      <H2>Monthly</H2>
      {c.bills.length ? (
        <>
          <ul className="space-y-1 text-sm">
            {c.bills.map((b) => (
              <li key={b.name} className="flex justify-between gap-2">
                <span className="min-w-0 truncate">{b.name}</span>
                <span className="tnum shrink-0">
                  {usd(b.share ?? b.amount)}
                  {b.share != null && b.share !== b.amount ? <span className="text-stone-500"> of {usd(b.amount)}</span> : null}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-sm">
            <span className="tnum font-semibold">{usd(Math.round(total * 100) / 100)}</span> <span className="text-stone-500">a month from Money</span>
          </p>
          <Link href="/money" className="text-sm underline underline-offset-2">
            Change in Money →
          </Link>
        </>
      ) : (
        <p className="text-sm text-stone-500">
          Your car payment and insurance show here from{" "}
          <Link href="/money" className="underline underline-offset-2">
            Money
          </Link>{" "}
          if their bill names say what they are (like “Car payment” or “GEICO”).
        </p>
      )}
    </section>
  );
}
