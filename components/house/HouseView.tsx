"use client";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import {
  ACTIVE,
  DEFAULTS,
  STAGES,
  STATUS_LABEL,
  checklistProgress,
  downProgress,
  maxPriceFor,
  monthlyCost,
  parseAmount,
  perSqft,
  priceChange,
  short,
  usd,
  type Assumptions,
  type Listing,
  type ListingStatus,
  type Stage,
  type Step,
} from "@/lib/house";
import { formatTimeOf, fromTimeInput, prettyDate, ctDateOf, toTimeInput } from "@/lib/time";
import { useHouse, type HouseApi } from "./useHouse";

const H2 = ({ children }: { children: ReactNode }) => (
  <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{children}</h2>
);
const shortDate = (d: string) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });

export function HouseView() {
  const h = useHouse();
  const [error, setError] = useState<string | null>(null);
  if (!h.loaded) return <p className="mx-auto max-w-5xl text-stone-500">Loading…</p>;
  if (h.missingSql)
    return (
      <div className="mx-auto max-w-xl card p-4">
        <h1 className="mb-2 text-2xl font-bold">House hunting</h1>
        <p>Run the house-hunting SQL update in Supabase first.</p>
      </div>
    );
  if (!h.settings?.set_up_at) return <Setup h={h} />;
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">House hunting</h1>
        <Link href="/home" className="btn-ghost min-h-10 px-3 text-sm">
          ← Home
        </Link>
      </div>
      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700 dark:bg-red-950 dark:text-red-300" role="alert">
          {error}
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <Budget h={h} onError={setError} />
        <Checklist h={h} onError={setError} />
      </div>
      <Homes h={h} onError={setError} />
    </div>
  );
}

type Props = { h: HouseApi; onError: (e: string | null) => void };

function Setup({ h }: { h: HouseApi }) {
  const [price, setPrice] = useState("");
  const [down, setDown] = useState("");
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="text-2xl font-bold tracking-tight md:text-3xl">House hunting</h1>
      <div className="card space-y-3 p-4">
        <p>
          A home-buying checklist (dated steps land on Today), the homes you&apos;re watching with notes, tours and price changes, and what
          each one would cost a month. Only you can see it.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-sm text-stone-500">Top price (optional)</span>
            <input
              className="input tnum w-full"
              inputMode="decimal"
              placeholder="$350,000"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm text-stone-500">Down payment you plan (optional)</span>
            <input
              className="input tnum w-full"
              inputMode="decimal"
              placeholder="$35,000"
              value={down}
              onChange={(e) => setDown(e.target.value)}
            />
          </label>
        </div>
        <button
          className="btn-primary"
          onClick={async () => {
            const max_price = parseAmount(price);
            const down_payment = parseAmount(down);
            if (max_price === undefined || down_payment === undefined) return setErr("Enter amounts like 350000 or $350k.");
            setErr(await h.setup({ max_price, down_payment }));
          }}
        >
          Start house hunting
        </button>
        {err && <p className="text-red-600">{err}</p>}
      </div>
    </div>
  );
}

// ---- Budget --------------------------------------------------------------------------------------

function AmountField({
  label,
  value,
  onSave,
  suffix,
  placeholder,
  step,
}: {
  label: string;
  value: number | null;
  onSave: (v: number | null) => void;
  suffix?: string;
  placeholder?: string;
  step?: "pct";
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-stone-500">{label}</span>
      <span className="flex items-center gap-1">
        <input
          key={String(value)}
          className="input tnum w-full"
          inputMode="decimal"
          placeholder={placeholder}
          defaultValue={value == null ? "" : step === "pct" ? String(value) : value.toLocaleString("en-US")}
          onBlur={(e) => {
            const v = parseAmount(e.target.value);
            if (v === undefined) {
              e.target.value = value == null ? "" : String(value);
              return;
            }
            if (v !== value) onSave(v);
          }}
        />
        {suffix && <span className="text-sm text-stone-500">{suffix}</span>}
      </span>
    </label>
  );
}

function Budget({ h, onError }: Props) {
  const s = h.settings!;
  const a: Assumptions = { ...DEFAULTS, ...s };
  const goal = h.goals.find((g) => g.id === s.money_goal_id) ?? null;
  const saved = goal ? goal.saved : s.saved;
  const target = s.down_payment ?? goal?.target ?? null;
  const prog = downProgress(saved, target);
  const save = async (patch: Record<string, unknown>) => {
    const { error } = await h.supabase
      .from("house_settings")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("user_id", h.userId!);
    onError(error ? error.message : null);
    h.reload();
  };
  const atMax = s.max_price ? monthlyCost(s.max_price, a) : null;
  const canBuy = s.max_monthly ? maxPriceFor(s.max_monthly, a) : null;

  return (
    <section className="card min-w-0 space-y-3 p-4" aria-label="Budget">
      <H2>Budget</H2>
      <div>
        <p className="font-medium">Down payment</p>
        {prog ? (
          <>
            <p className="tnum text-stone-600 dark:text-stone-300">
              {usd(prog.have)} of {usd(prog.target)} ({prog.pct}%){prog.left > 0 ? ` · ${usd(prog.left)} to go` : " · ready ✓"}
            </p>
            <div
              className="mt-1 h-3 overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800"
              role="progressbar"
              aria-label="Down payment saved"
              aria-valuenow={prog.pct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="h-full rounded-full bg-green-700" style={{ width: `${prog.pct}%` }} />
            </div>
          </>
        ) : (
          <p className="text-sm text-stone-500">Set the down payment you plan to see your progress.</p>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <AmountField label="Down payment you plan" value={s.down_payment} placeholder="$35,000" onSave={(v) => save({ down_payment: v })} />
        {h.goals.length > 0 ? (
          <label className="block">
            <span className="mb-1 block text-sm text-stone-500">Saved so far comes from</span>
            <select
              className="input w-full"
              value={s.money_goal_id ?? ""}
              onChange={(e) => save({ money_goal_id: e.target.value || null })}
              aria-label="Money goal for the down payment"
            >
              <option value="">Typed in here</option>
              {h.goals.map((g) => (
                <option key={g.id} value={g.id}>
                  Money goal: {g.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {!goal && <AmountField label="Saved so far" value={s.saved} placeholder="$0" onSave={(v) => save({ saved: v })} />}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <AmountField label="Top price" value={s.max_price} placeholder="$350,000" onSave={(v) => save({ max_price: v })} />
        <AmountField
          label="Comfortable monthly payment"
          value={s.max_monthly}
          placeholder="$2,000"
          onSave={(v) => save({ max_monthly: v })}
        />
      </div>
      {(atMax || canBuy) && (
        <ul className="space-y-1 text-stone-600 dark:text-stone-300">
          {atMax && (
            <li>
              At <span className="tnum font-semibold">{short(s.max_price!)}</span>: about{" "}
              <span className="tnum font-semibold">{usd(atMax.total)}/mo</span>, {usd(atMax.cashToClose)} cash to close
              {atMax.assumedDown ? " (10% down)" : ""}.
            </li>
          )}
          {canBuy ? (
            <li>
              {usd(s.max_monthly)}/mo buys up to about <span className="tnum font-semibold">{short(canBuy)}</span>
              {a.down_payment == null ? " (10% down)" : ` with ${usd(a.down_payment)} down`}.
            </li>
          ) : null}
        </ul>
      )}
      <details>
        <summary className="min-h-11 cursor-pointer py-2 text-sm text-stone-500">
          Rate, taxes and insurance: {a.rate}% · {a.term_years} yr · tax {a.tax_rate}% · insurance {usd(a.insurance_month)}/mo
        </summary>
        <div className="grid grid-cols-2 gap-3 pt-2 sm:grid-cols-3">
          <AmountField label="Interest rate" step="pct" suffix="%" value={a.rate} onSave={(v) => v != null && save({ rate: v })} />
          <label className="block">
            <span className="mb-1 block text-sm text-stone-500">Loan length</span>
            <select className="input w-full" value={a.term_years} onChange={(e) => save({ term_years: Number(e.target.value) })}>
              {[15, 20, 30].map((y) => (
                <option key={y} value={y}>
                  {y} years
                </option>
              ))}
            </select>
          </label>
          <AmountField
            label="Property tax (yearly)"
            step="pct"
            suffix="%"
            value={a.tax_rate}
            onSave={(v) => v != null && save({ tax_rate: v })}
          />
          <AmountField label="Insurance per month" value={a.insurance_month} onSave={(v) => v != null && save({ insurance_month: v })} />
          <AmountField
            label="PMI under 20% down"
            step="pct"
            suffix="%"
            value={a.pmi_rate}
            onSave={(v) => v != null && save({ pmi_rate: v })}
          />
          <AmountField
            label="Closing costs"
            step="pct"
            suffix="%"
            value={a.closing_pct}
            onSave={(v) => v != null && save({ closing_pct: v })}
          />
        </div>
        <p className="pt-2 text-xs text-stone-500">
          Estimates for comparing homes, not a loan quote. A listing&apos;s own tax and HOA are used when you add them.
        </p>
      </details>
    </section>
  );
}

// ---- Checklist -----------------------------------------------------------------------------------

function Checklist({ h, onError }: Props) {
  const prog = checklistProgress(h.steps);
  const [open, setOpen] = useState<Stage | null>(null);
  const shown = open ?? prog.current ?? "ready";
  const [title, setTitle] = useState("");

  const toggle = async (st: Step) => {
    const done = !st.done;
    await h.supabase
      .from("house_steps")
      .update({ done, done_at: done ? new Date().toISOString() : null })
      .eq("id", st.id);
    if (done)
      await h.supabase
        .from("tasks")
        .update({ status: "done", completed_at: new Date().toISOString() })
        .eq("house_step_id", st.id)
        .in("status", ["todo", "doing"]);
    await h.sync();
  };
  const setDate = async (st: Step, due_on: string) => {
    const { error } = await h.supabase
      .from("house_steps")
      .update({ due_on: due_on || null })
      .eq("id", st.id);
    onError(error?.message ?? null);
    // A new date moves an open task with it; a date today or earlier makes the task now.
    if (due_on)
      await h.supabase
        .from("tasks")
        .update({ plan_date: due_on > h.today ? due_on : h.today })
        .eq("house_step_id", st.id)
        .in("status", ["todo", "doing"]);
    else await h.supabase.from("tasks").delete().eq("house_step_id", st.id).in("status", ["todo", "doing"]);
    await h.sync();
  };
  const remove = async (st: Step) => {
    await h.supabase.from("house_steps").delete().eq("id", st.id);
    await h.sync();
  };
  const add = async () => {
    if (!title.trim()) return;
    const sort = Math.max(0, ...h.steps.filter((s) => s.stage === shown).map((s) => s.sort + 1));
    const { error } = await h.supabase
      .from("house_steps")
      .insert({ user_id: h.userId, stage: shown, title: title.trim().slice(0, 200), sort });
    onError(error?.message ?? null);
    setTitle("");
    h.reload();
  };
  const list = h.steps.filter((s) => s.stage === shown);

  return (
    <section className="card min-w-0 p-4" aria-label="Checklist">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <H2>Checklist</H2>
        <span className="tnum text-sm text-stone-500">
          {prog.done} of {prog.total} done
        </span>
      </div>
      <div className="mb-3 flex gap-1 overflow-x-auto" role="tablist" aria-label="Stages">
        {prog.by.map((st) => (
          <button
            key={st.id}
            role="tab"
            aria-selected={shown === st.id}
            className={`btn min-h-10 shrink-0 px-3 text-sm ${shown === st.id ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "text-stone-600 dark:text-stone-400"}`}
            onClick={() => setOpen(st.id)}
          >
            {st.label}{" "}
            <span className="tnum opacity-70">
              {st.done}/{st.total}
            </span>
          </button>
        ))}
      </div>
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {list.map((st) => (
          <li key={st.id} className="flex items-center gap-2 py-2 sm:gap-3">
            <input type="checkbox" className="size-5 shrink-0" checked={st.done} onChange={() => toggle(st)} aria-label={st.title} />
            <span className={`min-w-0 flex-1 ${st.done ? "text-stone-400 line-through" : ""}`}>{st.title}</span>
            {!st.done && (
              <input
                type="date"
                className="input min-h-10 w-36 shrink-0 py-1 text-sm"
                defaultValue={st.due_on ?? ""}
                key={`${st.id}:${st.due_on}`}
                onChange={(e) => setDate(st, e.target.value)}
                aria-label={`Date for ${st.title}`}
              />
            )}
            <button className="btn-ghost min-h-10 shrink-0 px-2 text-xs text-stone-400" onClick={() => remove(st)} aria-label={`Remove ${st.title}`}>
              ✕
            </button>
          </li>
        ))}
      </ul>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input
          className="input flex-1"
          placeholder={`Add a step to ${STAGES.find((x) => x.id === shown)?.label}`}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-label="New step"
        />
        <button className="btn-outline">Add</button>
      </form>
      <p className="mt-2 text-sm text-stone-500">Give a step a date and it shows up on Today that day.</p>
    </section>
  );
}

// ---- Homes ---------------------------------------------------------------------------------------

type Draft = {
  address: string;
  url: string;
  price: string;
  beds: string;
  baths: string;
  sqft: string;
  year_built: string;
  hoa_month: string;
  tax_year: string;
};
const EMPTY_DRAFT: Draft = { address: "", url: "", price: "", beds: "", baths: "", sqft: "", year_built: "", hoa_month: "", tax_year: "" };
const str = (n: number | null | undefined) => (n == null ? "" : String(n));

function AddHome({ h, onDone, onError }: Props & { onDone: () => void }) {
  const [paste, setPaste] = useState("");
  const [d, setD] = useState<Draft>(EMPTY_DRAFT);
  const [reading, setReading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: e.target.value });

  const read = async () => {
    setReading(true);
    setMsg(null);
    try {
      const r = await fetch("/api/house/parse", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: paste }),
      });
      const j = await r.json();
      if (!r.ok) return setMsg(j.error ?? "Couldn't read that.");
      setD({
        address: j.address,
        url: j.url ?? "",
        price: str(j.price),
        beds: str(j.beds),
        baths: str(j.baths),
        sqft: str(j.sqft),
        year_built: str(j.year_built),
        hoa_month: str(j.hoa_month),
        tax_year: str(j.tax_year),
      });
      setMsg("Check the details, then save.");
    } finally {
      setReading(false);
    }
  };
  const save = async () => {
    if (!d.address.trim()) return setMsg("Add the address.");
    const nums = {
      price: parseAmount(d.price),
      beds: parseAmount(d.beds),
      baths: parseAmount(d.baths),
      sqft: parseAmount(d.sqft),
      year_built: parseAmount(d.year_built),
      hoa_month: parseAmount(d.hoa_month),
      tax_year: parseAmount(d.tax_year),
    };
    if (Object.values(nums).some((v) => v === undefined)) return setMsg("Numbers only in the number boxes (like 349900 or $350k).");
    const url = d.url.trim();
    if (url && !/^https?:\/\//i.test(url)) return setMsg("The link should start with https://");
    const { error } = await h.supabase
      .from("house_listings")
      .insert({
        user_id: h.userId,
        address: d.address.trim().slice(0, 300),
        url: url || null,
        ...nums,
        sqft: nums.sqft == null ? null : Math.round(nums.sqft),
        year_built: nums.year_built == null ? null : Math.round(nums.year_built),
      });
    if (error) return onError(error.message);
    onError(null);
    onDone();
    h.reload();
  };

  return (
    <div className="mb-4 space-y-3 rounded-xl border border-stone-200 p-3 dark:border-stone-700">
      <label className="block">
        <span className="mb-1 block text-sm text-stone-500">
          Paste the listing (from Zillow, Redfin, an agent&apos;s email…) and Claude fills in the details
        </span>
        <textarea className="input min-h-24 w-full" value={paste} onChange={(e) => setPaste(e.target.value)} aria-label="Pasted listing" />
      </label>
      <button className="btn-outline" disabled={reading || paste.trim().length < 20} onClick={read}>
        {reading ? "Reading…" : "Fill in with Claude"}
      </button>
      <p className="text-xs text-stone-500">Claude sees only what you paste here, never your budget or savings.</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <input className="input col-span-2" placeholder="Address" value={d.address} onChange={set("address")} aria-label="Address" />
        <input className="input col-span-2" placeholder="Link (optional)" value={d.url} onChange={set("url")} aria-label="Link" />
        <input className="input tnum" inputMode="decimal" placeholder="Price" value={d.price} onChange={set("price")} aria-label="Price" />
        <input className="input tnum" inputMode="decimal" placeholder="Beds" value={d.beds} onChange={set("beds")} aria-label="Beds" />
        <input className="input tnum" inputMode="decimal" placeholder="Baths" value={d.baths} onChange={set("baths")} aria-label="Baths" />
        <input
          className="input tnum"
          inputMode="numeric"
          placeholder="Sq ft"
          value={d.sqft}
          onChange={set("sqft")}
          aria-label="Square feet"
        />
        <input
          className="input tnum"
          inputMode="numeric"
          placeholder="Year built"
          value={d.year_built}
          onChange={set("year_built")}
          aria-label="Year built"
        />
        <input
          className="input tnum"
          inputMode="decimal"
          placeholder="HOA / month"
          value={d.hoa_month}
          onChange={set("hoa_month")}
          aria-label="HOA per month"
        />
        <input
          className="input tnum"
          inputMode="decimal"
          placeholder="Tax / year"
          value={d.tax_year}
          onChange={set("tax_year")}
          aria-label="Property tax per year"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primary" onClick={save}>
          Save home
        </button>
        <button className="btn-ghost" onClick={onDone}>
          Cancel
        </button>
        {msg && <span className="text-sm text-stone-600 dark:text-stone-300">{msg}</span>}
      </div>
    </div>
  );
}

type Filter = "active" | "closed" | "all";
type Sort = "new" | "price" | "monthly" | "rating";

function Homes({ h, onError }: Props) {
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState<Filter>("active");
  const [sort, setSort] = useState<Sort>("new");
  const a: Assumptions = { ...DEFAULTS, ...h.settings! };
  const monthly = (l: Listing) => (l.price ? monthlyCost(l.price, a, l).total : Infinity);
  const shown = useMemo(() => {
    const list = h.listings.filter((l) =>
      filter === "all" ? true : filter === "active" ? ACTIVE.includes(l.status) : !ACTIVE.includes(l.status),
    );
    const by: Record<Sort, (x: Listing, y: Listing) => number> = {
      new: (x, y) => y.created_at.localeCompare(x.created_at),
      price: (x, y) => (x.price ?? Infinity) - (y.price ?? Infinity),
      monthly: (x, y) => monthly(x) - monthly(y),
      rating: (x, y) => (y.rating ?? 0) - (x.rating ?? 0),
    };
    return [...list].sort(by[sort]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [h.listings, filter, sort, h.settings]);
  const counts = {
    active: h.listings.filter((l) => ACTIVE.includes(l.status)).length,
    closed: h.listings.filter((l) => !ACTIVE.includes(l.status)).length,
    all: h.listings.length,
  };

  return (
    <section className="card p-4" aria-label="Homes">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <H2>Homes</H2>
        <div className="flex gap-1" role="group" aria-label="Show">
          {(["active", "closed", "all"] as Filter[]).map((f) => (
            <button
              key={f}
              aria-pressed={filter === f}
              className={`min-h-10 rounded-full border px-3 text-sm ${filter === f ? "border-green-700 bg-green-700 text-white" : "border-stone-300 dark:border-stone-700"}`}
              onClick={() => setFilter(f)}
            >
              {f === "active" ? "Looking" : f === "closed" ? "Passed & gone" : "All"} <span className="tnum">{counts[f]}</span>
            </button>
          ))}
        </div>
        <select
          className="input min-h-10 w-auto py-1 text-sm"
          value={sort}
          onChange={(e) => setSort(e.target.value as Sort)}
          aria-label="Sort homes"
        >
          <option value="new">Newest</option>
          <option value="price">Price</option>
          <option value="monthly">Monthly cost</option>
          <option value="rating">Rating</option>
        </select>
        <button className="btn-primary ml-auto min-h-10" onClick={() => setAdding(!adding)}>
          {adding ? "Close" : "+ Add home"}
        </button>
      </div>
      {adding && <AddHome h={h} onError={onError} onDone={() => setAdding(false)} />}
      {shown.length === 0 ? (
        <p className="text-stone-500">
          {h.listings.length
            ? "Nothing here."
            : "No homes yet. Add one you're watching: paste the listing and Claude fills in the details."}
        </p>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {shown.map((l) => (
            <ListingCard key={l.id} h={h} l={l} a={a} onError={onError} />
          ))}
        </ul>
      )}
    </section>
  );
}

function ListingCard({ h, l, a, onError }: Props & { l: Listing; a: Assumptions }) {
  const [more, setMore] = useState(false);
  const [tourDay, setTourDay] = useState(l.tour_at ? ctDateOf(l.tour_at) : "");
  const [tourTime, setTourTime] = useState(l.tour_at ? toTimeInput(l.tour_at) : "10:00");
  const cost = l.price ? monthlyCost(l.price, a, l) : null;
  const change = priceChange(h.prices.filter((p) => p.listing_id === l.id));
  const psf = perSqft(l);
  const over = cost && h.settings?.max_monthly ? cost.total > h.settings.max_monthly : false;
  const facts = [
    l.beds != null && `${l.beds} bd`,
    l.baths != null && `${l.baths} ba`,
    l.sqft != null && `${l.sqft.toLocaleString("en-US")} sq ft`,
    psf && `$${psf}/sq ft`,
    l.year_built && `built ${l.year_built}`,
    l.hoa_month ? `HOA ${usd(l.hoa_month)}/mo` : null,
  ].filter(Boolean);

  const update = async (patch: Partial<Listing>) => {
    const { error } = await h.supabase.from("house_listings").update(patch).eq("id", l.id);
    onError(error?.message ?? null);
    h.reload();
  };
  const setTour = async () => {
    if (!tourDay) return;
    const start_at = fromTimeInput(tourDay, tourTime || "10:00");
    const title = `Tour: ${l.address}`.slice(0, 200);
    let task_id = l.task_id;
    if (task_id) {
      const { data } = await h.supabase
        .from("tasks")
        .update({ plan_date: tourDay, start_at, title })
        .eq("id", task_id)
        .in("status", ["todo", "doing"])
        .select("id");
      if (!data?.length) task_id = null;
    }
    if (!task_id) {
      const { data, error } = await h.supabase
        .from("tasks")
        .insert({ title, area: "personal", plan_date: tourDay, start_at, duration_min: 45, priority: 1, source: "house", notes: l.url })
        .select("id")
        .single();
      if (error) return onError(error.message);
      task_id = data.id;
    }
    await update({ tour_at: start_at, task_id, status: l.status === "watching" ? "tour" : l.status });
    await h.sync();
  };
  const cancelTour = async () => {
    if (l.task_id) await h.supabase.from("tasks").delete().eq("id", l.task_id).in("status", ["todo", "doing"]);
    await update({ tour_at: null, task_id: null, status: l.status === "tour" ? "watching" : l.status });
    setTourDay("");
    await h.sync();
  };
  const remove = async () => {
    if (!window.confirm(`Remove ${l.address}?`)) return;
    if (l.task_id) await h.supabase.from("tasks").delete().eq("id", l.task_id).in("status", ["todo", "doing"]);
    await h.supabase.from("house_listings").delete().eq("id", l.id);
    await h.sync();
  };
  const text = (k: "pros" | "cons" | "notes", label: string) => (
    <label className="block">
      <span className="text-xs font-medium uppercase tracking-wide text-stone-500">{label}</span>
      <textarea
        className="mt-0.5 w-full resize-none rounded-lg bg-transparent text-sm outline-none focus:bg-stone-50 dark:focus:bg-stone-900"
        rows={l[k] ? 2 : 1}
        defaultValue={l[k] ?? ""}
        placeholder="—"
        onBlur={(e) => (e.target.value.trim() || null) !== l[k] && update({ [k]: e.target.value.trim() || null })}
        aria-label={`${label} for ${l.address}`}
      />
    </label>
  );

  return (
    <li
      className={`rounded-xl border p-3 ${ACTIVE.includes(l.status) ? "border-stone-200 dark:border-stone-700" : "border-stone-100 opacity-70 dark:border-stone-800"}`}
      aria-label={l.address}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {l.url ? (
            <a href={l.url} target="_blank" rel="noopener noreferrer" className="font-semibold underline-offset-2 hover:underline">
              {l.address} ↗
            </a>
          ) : (
            <span className="font-semibold">{l.address}</span>
          )}
          {facts.length > 0 && <p className="text-sm text-stone-500">{facts.join(" · ")}</p>}
        </div>
        <select
          className="input min-h-10 w-auto shrink-0 py-1 text-sm"
          value={l.status}
          onChange={(e) => update({ status: e.target.value as ListingStatus })}
          aria-label={`Status for ${l.address}`}
        >
          {(Object.keys(STATUS_LABEL) as ListingStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="tnum text-xl font-bold">{usd(l.price)}</span>
        {change && change.last !== 0 && (
          <span
            className={`tnum text-sm font-medium ${change.last < 0 ? "text-green-700 dark:text-green-400" : "text-red-700 dark:text-red-400"}`}
          >
            {change.last < 0 ? "▼" : "▲"} {usd(Math.abs(change.last))} on {shortDate(change.lastOn)}
          </span>
        )}
        {cost && (
          <button
            className={`tnum text-sm underline decoration-dotted underline-offset-2 ${over ? "font-semibold text-amber-700 dark:text-amber-400" : "text-stone-600 dark:text-stone-300"}`}
            onClick={() => setMore(!more)}
            aria-expanded={more}
          >
            ≈ {usd(cost.total)}/mo{over ? " · over your monthly" : ""}
          </button>
        )}
      </div>
      {more && cost && (
        <p className="tnum mt-1 rounded-lg bg-stone-50 px-2 py-1 text-sm text-stone-600 dark:bg-stone-900 dark:text-stone-300">
          Mortgage {usd(cost.pi)} · tax {usd(cost.tax)} · insurance {usd(cost.insurance)}
          {cost.pmi ? ` · PMI ${usd(cost.pmi)}` : ""}
          {cost.hoa ? ` · HOA ${usd(cost.hoa)}` : ""}
          <br />
          {usd(cost.down)} down ({cost.downPct}%){cost.assumedDown ? ", assumed" : ""} · {usd(cost.cashToClose)} cash to close
        </p>
      )}

      <div className="mt-2 flex items-center gap-1" role="group" aria-label={`Rating for ${l.address}`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            className={`min-h-9 min-w-9 text-lg ${l.rating && n <= l.rating ? "text-amber-500" : "text-stone-300 dark:text-stone-600"}`}
            aria-label={`${n} star${n > 1 ? "s" : ""}`}
            aria-pressed={l.rating === n}
            onClick={() => update({ rating: l.rating === n ? null : n })}
          >
            ★
          </button>
        ))}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        {l.tour_at ? (
          <>
            <span className="rounded-lg bg-green-50 px-2 py-1 dark:bg-green-950/40">
              Tour {prettyDate(ctDateOf(l.tour_at), h.today)} at {formatTimeOf(l.tour_at)}
            </span>
            <button className="btn-ghost min-h-10 px-2 text-sm text-red-600" onClick={cancelTour}>
              Cancel tour
            </button>
          </>
        ) : (
          <>
            <input
              type="date"
              className="input min-h-10 w-36 py-1 text-sm"
              value={tourDay}
              onChange={(e) => setTourDay(e.target.value)}
              aria-label={`Tour date for ${l.address}`}
            />
            <input
              type="time"
              className="input min-h-10 w-28 py-1 text-sm"
              value={tourTime}
              onChange={(e) => setTourTime(e.target.value)}
              aria-label={`Tour time for ${l.address}`}
            />
            <button className="btn-outline min-h-10 px-3 text-sm" disabled={!tourDay} onClick={setTour}>
              Set tour
            </button>
          </>
        )}
      </div>

      <div className="mt-2 grid gap-1 sm:grid-cols-2">
        {text("pros", "Pros")}
        {text("cons", "Cons")}
      </div>
      {text("notes", "Notes")}

      <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-stone-100 pt-2 text-sm dark:border-stone-800">
        <label className="flex items-center gap-1 text-stone-500">
          New price
          <input
            className="input tnum min-h-10 w-28 py-1 text-sm"
            inputMode="decimal"
            key={String(l.price)}
            placeholder={l.price ? short(l.price) : "$"}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            onBlur={(e) => {
              const v = parseAmount(e.target.value);
              if (v === undefined) return onError("Enter the price like 339900 or $340k.");
              if (v != null && v !== l.price) update({ price: v });
            }}
            aria-label={`New price for ${l.address}`}
          />
        </label>
        {change && (
          <span className="tnum text-stone-500">{change.points.map((p) => `${shortDate(p.seen_on)} ${short(p.price)}`).join(" → ")}</span>
        )}
        <button className="btn-ghost ml-auto min-h-10 px-2 text-xs text-stone-400" onClick={remove} aria-label={`Remove ${l.address}`}>
          Remove
        </button>
      </div>
    </li>
  );
}
