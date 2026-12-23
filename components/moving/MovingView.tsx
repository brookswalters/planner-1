"use client";
import Link from "next/link";
import { useState } from "react";
import { dollars, monthly, parseMoney, type AptListing } from "@/lib/apartments";
import { countdown, daysBeforeFor, groupSteps, moveProgress, starterItems, type MoveItem, type MoveKind } from "@/lib/moving";
import { prettyDateYear } from "@/lib/time";
import { useMoving, type MovingApi } from "./useMoving";

type Section = "steps" | "address" | "pack" | "cost";
const SECTIONS: { id: Section; label: string }[] = [
  { id: "steps", label: "Checklist" },
  { id: "address", label: "New address" },
  { id: "pack", label: "Packing" },
  { id: "cost", label: "Budget" },
];

export function MovingView() {
  const m = useMoving();
  if (!m.loaded) return <p className="p-4 text-stone-500">Loading…</p>;
  if (!m.ready)
    return (
      <div className="mx-auto max-w-2xl space-y-2 p-4">
        <h1 className="text-2xl font-bold">Moving plan</h1>
        <p className="text-stone-600 dark:text-stone-400">Run the moving plan SQL in Supabase first, then reload.</p>
      </div>
    );
  return <div className="mx-auto max-w-3xl space-y-4 p-4 pb-28 md:p-6">{m.move ? <Plan m={m} /> : <Start m={m} />}</div>;
}

// ---- starting a move ----------------------------------------------------------------------------

function Start({ m }: { m: MovingApi }) {
  const candidates = m.listings.filter((l) => ["signed", "approved", "applied"].includes(l.status));
  const fromUrl = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("from") : null;
  const first = candidates.find((l) => l.id === fromUrl) ?? candidates.find((l) => l.status === "signed") ?? candidates[0] ?? null;
  const [listingId, setListingId] = useState(first?.id ?? "");
  const listing = m.listings.find((l) => l.id === listingId) ?? null;
  const [date, setDate] = useState(first?.available_on && first.available_on > m.today ? first.available_on : "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const { data: mv, error } = await m.supabase
      .from("moves")
      .insert({ name: listing ? `Moving to ${listing.name}` : "Our move", move_on: date, listing_id: listing?.id ?? null })
      .select("id")
      .single();
    if (error) {
      setBusy(false);
      return setErr(error.message);
    }
    // Your Home inventory's rooms (just their names) start the packing list.
    const { data: rooms } = await m.supabase.from("home_items").select("room").eq("user_id", m.userId).not("room", "is", null).limit(1000);
    const rows = starterItems(mv.id, {
      rooms: [...new Set((rooms ?? []).map((r: { room: string | null }) => r.room ?? ""))],
      deposit: listing?.deposit ?? null,
      firstMonth: listing ? monthly(listing) : null,
      petFee: listing?.pet_fee ?? null,
    });
    const e2 = await m.run((sb) => sb.from("move_items").insert(rows));
    setBusy(false);
    if (e2) setErr(e2);
  };
  return (
    <>
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Moving plan</h1>
        <p className="text-sm text-stone-500">
          A checklist that counts back from move day, the places that need your new address, packing by room and a moving budget.
          {m.paired ? ` Shared with ${m.partner}.` : " Pair up in Us to share it with your person."}
        </p>
      </header>
      <form className="card space-y-3 p-4" onSubmit={start} aria-label="Start a move">
        <h2 className="font-semibold">Start a move</h2>
        {candidates.length > 0 && (
          <label className="block text-sm">
            <span className="text-stone-500">Moving to</span>
            <select
              className="input"
              value={listingId}
              onChange={(e) => {
                setListingId(e.target.value);
                const l = m.listings.find((x) => x.id === e.target.value);
                if (l?.available_on && l.available_on > m.today) setDate(l.available_on);
              }}
            >
              <option value="">Somewhere else</option>
              {candidates.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="block text-sm">
          <span className="text-stone-500">Move day</span>
          <input className="input" type="date" required min={m.today} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        {listing && (
          <p className="text-xs text-stone-500">The budget starts with its deposit, first month and pet fee from Apartment search.</p>
        )}
        {err && <p className="text-sm text-red-700">{err}</p>}
        <button className="btn-primary" disabled={busy || !date}>
          {busy ? "Starting…" : "Start the plan"}
        </button>
      </form>
      {candidates.length === 0 && (
        <p className="text-sm text-stone-500">
          Still looking? <Link href="/apartments" className="underline">Apartment search</Link> keeps the places you like, and you can start the plan
          from the one you sign.
        </p>
      )}
    </>
  );
}

// ---- the plan -----------------------------------------------------------------------------------

function Plan({ m }: { m: MovingApi }) {
  const move = m.move!;
  const [section, setSection] = useState<Section>("steps");
  const [editDate, setEditDate] = useState(false);
  const p = moveProgress(move, m.items, m.today);
  const listing: AptListing | null = move.listing_id ? (m.listings.find((l) => l.id === move.listing_id) ?? null) : null;
  return (
    <>
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight [overflow-wrap:anywhere] md:text-3xl">{move.name}</h1>
        <p className="text-stone-600 dark:text-stone-400">
          🚚 Move day {prettyDateYear(move.move_on, m.today)},{" "}
          <b className="font-semibold text-stone-900 dark:text-stone-100">{countdown(p.days)}</b>{" "}
          <button className="text-sm underline" onClick={() => setEditDate((x) => !x)} aria-label="Change move day">
            Change
          </button>
        </p>
        {editDate && <DateEdit m={m} onDone={() => setEditDate(false)} />}
        <p className="text-sm text-stone-500">
          {listing && (
            <>
              <Link href="/apartments" className="underline">
                {listing.name}
              </Link>
              {" · "}
            </>
          )}
          {m.paired ? `Shared with ${m.partner}` : "Just you (pair up in Us to share it)"}
        </p>
      </header>

      <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        {[
          ["Checklist", `${p.steps.done}/${p.steps.total}`],
          ["Addresses", `${p.addresses.done}/${p.addresses.total}`],
          ["Rooms packed", `${p.packed.done}/${p.packed.total}`],
          ["Budget", p.budget ? `${dollars(p.paid)} of ${dollars(p.budget)}` : "—"],
        ].map(([k, v]) => (
          <div key={k} className="card p-3">
            <dt className="text-stone-500">{k}</dt>
            <dd className="tnum font-semibold">{v}</dd>
          </div>
        ))}
      </dl>

      <nav className="-mx-1 flex gap-1 overflow-x-auto px-1" role="tablist" aria-label="Moving sections">
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            role="tab"
            aria-selected={section === s.id}
            onClick={() => setSection(s.id)}
            className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-medium ${section === s.id ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "text-stone-500"}`}
          >
            {s.label}
          </button>
        ))}
      </nav>

      {section === "steps" && <Steps m={m} />}
      {section === "address" && (
        <Checks
          m={m}
          kind="address"
          intro="Everywhere that needs your new address. Tick each one once it's changed."
          addLabel="Add a place"
        />
      )}
      {section === "pack" && <Checks m={m} kind="pack" intro="Tick a room once it's all in boxes." addLabel="Add a room" />}
      {section === "cost" && <Budget m={m} />}

      <Finish m={m} />
    </>
  );
}

function DateEdit({ m, onDone }: { m: MovingApi; onDone: () => void }) {
  const [d, setD] = useState(m.move!.move_on);
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const err = await m.run((sb) => sb.from("moves").update({ move_on: d }).eq("id", m.move!.id));
        if (!err) onDone();
      }}
    >
      <input className="input w-auto!" type="date" required value={d} onChange={(e) => setD(e.target.value)} aria-label="New move day" />
      <button className="btn-primary">Save</button>
      <span className="basis-full text-xs text-stone-500">Every step moves with it.</span>
    </form>
  );
}

function Who({ m, it }: { m: MovingApi; it: MoveItem }) {
  if (!m.paired) return null;
  const label = !it.who ? "Either" : it.who === m.userId ? "You" : m.partner;
  const next = !it.who ? m.userId : it.who === m.userId ? m.partnerId : null;
  return (
    <button
      className="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-700 dark:bg-stone-800 dark:text-stone-300"
      onClick={() => void m.patch(it.id, { who: next })}
      aria-label={`Who: ${label}. Change`}
    >
      {label}
    </button>
  );
}

function Tick({ m, it }: { m: MovingApi; it: MoveItem }) {
  return (
    <input
      type="checkbox"
      className="mt-0.5 size-5 shrink-0"
      checked={it.done}
      onChange={() => void m.patch(it.id, { done: !it.done, done_by: it.done ? null : m.userId })}
      aria-label={`Done: ${it.title}`}
    />
  );
}

function Remove({ m, it }: { m: MovingApi; it: MoveItem }) {
  return (
    <button
      className="shrink-0 px-1 text-stone-400 hover:text-red-600"
      onClick={() => void m.run((sb) => sb.from("move_items").delete().eq("id", it.id))}
      aria-label={`Remove ${it.title}`}
    >
      ×
    </button>
  );
}

function Steps({ m }: { m: MovingApi }) {
  const move = m.move!;
  const groups = groupSteps(move, m.items, m.today);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [showDone, setShowDone] = useState(false);
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = await m.run((sb) =>
      sb.from("move_items").insert({ move_id: move.id, kind: "step", title: title.trim(), days_before: daysBeforeFor(move, date || move.move_on), sort: 100 }),
    );
    if (!err) {
      setTitle("");
      setDate("");
    }
  };
  return (
    <section className="space-y-4" aria-label="Checklist">
      {groups
        .filter((g) => g.id !== "done" || showDone)
        .map((g) => (
          <div key={g.id}>
            <h2 className={`font-semibold ${g.id === "late" ? "text-red-700 dark:text-red-400" : ""}`}>{g.label}</h2>
            <ul>
              {g.items.map((it) => (
                <li key={it.id} className="flex items-start gap-3 border-b border-stone-200 py-2 dark:border-stone-800">
                  <Tick m={m} it={it} />
                  <span className="min-w-0 flex-1">
                    <span className={`block [overflow-wrap:anywhere] ${it.done ? "text-stone-400 line-through" : ""}`}>{it.title}</span>
                    <span className="block text-xs text-stone-500">
                      {it.days_before === 0 ? "Move day" : prettyDateYear(it.due, m.today)}
                      {it.done && it.done_by && m.paired ? ` · done by ${it.done_by === m.userId ? "you" : m.partner}` : ""}
                    </span>
                  </span>
                  <Who m={m} it={it} />
                  <Remove m={m} it={it} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      {groups.some((g) => g.id === "done") && (
        <button className="text-sm text-stone-500 underline" onClick={() => setShowDone((s) => !s)}>
          {showDone ? "Hide done" : `Show ${groups.find((g) => g.id === "done")!.items.length} done`}
        </button>
      )}
      <form className="card flex flex-wrap items-end gap-2 p-3" onSubmit={add}>
        <label className="block min-w-0 flex-1 basis-48 text-sm">
          <span className="text-stone-500">Add a step</span>
          <input className="input" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Book the cleaners…" />
        </label>
        <label className="block min-w-0 text-sm">
          <span className="text-stone-500">By</span>
          <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Due" />
        </label>
        <button className="btn-primary">Add</button>
      </form>
    </section>
  );
}

function Checks({ m, kind, intro, addLabel }: { m: MovingApi; kind: Exclude<MoveKind, "step" | "cost">; intro: string; addLabel: string }) {
  const list = m.items.filter((i) => i.kind === kind);
  const [title, setTitle] = useState("");
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = await m.run((sb) => sb.from("move_items").insert({ move_id: m.move!.id, kind, title: title.trim(), sort: list.length }));
    if (!err) setTitle("");
  };
  return (
    <section className="space-y-2" aria-label={kind === "address" ? "New address" : "Packing"}>
      <p className="text-sm text-stone-500">{intro}</p>
      <ul>
        {list.map((it) => (
          <li key={it.id} className="flex items-start gap-3 border-b border-stone-200 py-2 dark:border-stone-800">
            <Tick m={m} it={it} />
            <span className={`min-w-0 flex-1 [overflow-wrap:anywhere] ${it.done ? "text-stone-400 line-through" : ""}`}>{it.title}</span>
            <Who m={m} it={it} />
            <Remove m={m} it={it} />
          </li>
        ))}
      </ul>
      <form className="flex gap-2" onSubmit={add}>
        <input className="input" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={addLabel} aria-label={addLabel} />
        <button className="btn-outline shrink-0">Add</button>
      </form>
    </section>
  );
}

function Budget({ m }: { m: MovingApi }) {
  const list = m.items.filter((i) => i.kind === "cost");
  const p = moveProgress(m.move!, m.items, m.today);
  const [title, setTitle] = useState("");
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = await m.run((sb) => sb.from("move_items").insert({ move_id: m.move!.id, kind: "cost", title: title.trim(), sort: list.length }));
    if (!err) setTitle("");
  };
  return (
    <section className="space-y-2" aria-label="Budget">
      <p className="text-sm text-stone-500">What the move costs. Tick a line once it&apos;s paid.</p>
      <ul>
        {list.map((it) => (
          <li key={it.id} className="flex items-center gap-3 border-b border-stone-200 py-2 dark:border-stone-800">
            <Tick m={m} it={it} />
            <span className={`min-w-0 flex-1 [overflow-wrap:anywhere] ${it.done ? "text-stone-400" : ""}`}>{it.title}</span>
            <AmountInput key={`${it.id}-${it.amount}`} m={m} it={it} />
            <Remove m={m} it={it} />
          </li>
        ))}
      </ul>
      <p className="tnum flex justify-between border-t border-stone-300 pt-2 font-semibold dark:border-stone-700">
        <span>Total</span>
        <span>
          {dollars(p.budget)}
          {p.paid > 0 && <span className="block text-right text-sm font-normal text-stone-500">{dollars(p.paid)} paid · {dollars(Math.round((p.budget - p.paid) * 100) / 100)} to go</span>}
        </span>
      </p>
      <form className="flex gap-2" onSubmit={add}>
        <input className="input" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a cost" aria-label="Add a cost" />
        <button className="btn-outline shrink-0">Add</button>
      </form>
    </section>
  );
}

function AmountInput({ m, it }: { m: MovingApi; it: MoveItem }) {
  const [v, setV] = useState(it.amount != null ? String(it.amount) : "");
  const save = () => {
    const amt = parseMoney(v);
    if (amt === (it.amount == null ? null : Number(it.amount))) return;
    void m.run((sb) => sb.from("move_items").update({ amount: amt }).eq("id", it.id));
  };
  return (
    <input
      className="input tnum w-28! shrink-0 py-1.5! text-right"
      inputMode="decimal"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
      placeholder="$0"
      aria-label={`Amount for ${it.title}`}
    />
  );
}

function Finish({ m }: { m: MovingApi }) {
  const [sure, setSure] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-stone-200 pt-4 dark:border-stone-800">
      <button className="btn-outline" onClick={() => void m.run((sb) => sb.from("moves").update({ done: true }).eq("id", m.move!.id))}>
        🏠 We moved in. Wrap up the plan
      </button>
      {sure ? (
        <>
          <span className="text-sm">Delete the whole plan?</span>
          <button className="btn-ghost text-red-600" onClick={() => void m.run((sb) => sb.from("moves").delete().eq("id", m.move!.id))}>
            Delete
          </button>
          <button className="btn-ghost" onClick={() => setSure(false)}>
            Keep it
          </button>
        </>
      ) : (
        <button className="btn-ghost text-red-600" onClick={() => setSure(true)}>
          Delete plan
        </button>
      )}
    </div>
  );
}
