"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { MemoryForm } from "@/components/memories/MemoryForm";
import { useMemories } from "@/components/memories/useMemories";
import { WithPicker } from "@/components/play/VideoGames";
import { Sheet } from "@/components/Sheet";
import type { Memory } from "@/lib/memories";
import { supabaseBrowser } from "@/lib/supabase/client";
import { addDays, prettyDate } from "@/lib/time";
import {
  PACK_CATEGORIES,
  PACK_STARTER,
  dateRange,
  packFrom,
  tripMemory,
  tripPhase,
  tripProgress,
  tripSpend,
  tripWhen,
  type PackTemplateItem,
  type Trip,
  type TripItem,
  type Txn,
} from "@/lib/trips";
import { Field, Group, H2, PersonalPage, usePeopleNames } from "./shared";

const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

function useTrips() {
  const [supabase] = useState(supabaseBrowser);
  const { userId, today, refresh } = useData();
  const [trips, setTrips] = useState<Trip[]>([]);
  const [items, setItems] = useState<TripItem[]>([]);
  const [template, setTemplate] = useState<PackTemplateItem[]>([]);
  const [taskItems, setTaskItems] = useState<Set<string>>(new Set());
  const [loaded, setLoaded] = useState(false);
  const load = useCallback(async () => {
    if (!userId) return;
    const [tR, iR, pR, kR] = await Promise.all([
      supabase.from("trips").select("*").order("start_on", { ascending: true, nullsFirst: false }),
      supabase.from("trip_items").select("id, trip_id, kind, title, category, due_on, done, sort").order("sort").order("created_at"),
      supabase.from("packing_template").select("id, title, category, sort").order("sort"),
      supabase.from("tasks").select("trip_item_id").not("trip_item_id", "is", null),
    ]);
    setTrips(((tR.data ?? []) as Trip[]).map((t) => ({ ...t, budget: t.budget === null ? null : Number(t.budget) })));
    setItems((iR.data ?? []) as TripItem[]);
    setTemplate((pR.data ?? []) as PackTemplateItem[]);
    setTaskItems(new Set((kR.data ?? []).map((r) => r.trip_item_id as string)));
    setLoaded(true);
  }, [supabase, userId]);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);
  /** To-dos due today or earlier become tasks right away (otherwise the daily run does it). */
  const runTasks = useCallback(async () => {
    const { data } = await supabase.rpc("trip_tasks", { p_today: today });
    if (data) await refresh();
  }, [supabase, today, refresh]);
  return { supabase, userId, today, trips, items, template, taskItems, loaded, load, runTasks };
}
type TripsApi = ReturnType<typeof useTrips>;

export function TripsView() {
  const t = useTrips();
  const [sel, setSel] = useState<string | null>(null);
  const [edit, setEdit] = useState<Partial<Trip> | null>(null);
  const upcoming = t.trips.filter((x) => tripPhase(x, t.today) !== "past");
  const past = t.trips.filter((x) => tripPhase(x, t.today) === "past").reverse();
  const trip = t.trips.find((x) => x.id === sel) ?? upcoming[0] ?? past[0] ?? null;

  return (
    <PersonalPage
      title="Trips"
      action={
        <button className="btn-primary" onClick={() => setEdit({})}>
          Plan a trip
        </button>
      }
    >
      {t.loaded && t.trips.length === 0 ? (
        <section className="card space-y-2 p-6 text-center">
          <p className="text-lg">No trips yet.</p>
          <p className="text-stone-500">
            Add where and when, then a packing list (from your own reusable list) and the to-dos. Afterwards it becomes a memory with
            photos.
          </p>
        </section>
      ) : (
        <div className="grid gap-4 md:grid-cols-[16rem_minmax(0,1fr)] md:items-start">
          <nav className="space-y-3" aria-label="Your trips">
            {[
              ["Coming up", upcoming],
              ["Been", past],
            ].map(([label, list]) =>
              (list as Trip[]).length ? (
                <div key={label as string} className="space-y-1">
                  <H2>{label as string}</H2>
                  {(list as Trip[]).map((x) => (
                    <button
                      key={x.id}
                      onClick={() => setSel(x.id)}
                      aria-current={trip?.id === x.id ? "true" : undefined}
                      className={`block w-full rounded-xl px-3 py-2 text-left ${trip?.id === x.id ? "bg-green-100 dark:bg-green-950" : "hover:bg-stone-100 dark:hover:bg-stone-900"}`}
                    >
                      <span className="block font-medium">{x.destination}</span>
                      <span className="block text-xs text-stone-500">
                        {x.start_on ? `${dateRange(x.start_on, x.end_on)} · ${tripWhen(x, t.today)}` : "No dates yet"}
                      </span>
                    </button>
                  ))}
                </div>
              ) : null,
            )}
          </nav>
          {trip && <TripDetail key={trip.id} t={t} trip={trip} onEdit={() => setEdit(trip)} />}
        </div>
      )}
      {edit && (
        <TripSheet
          t={t}
          trip={edit}
          onClose={() => setEdit(null)}
          onSaved={(id) => {
            setSel(id);
            setEdit(null);
          }}
        />
      )}
    </PersonalPage>
  );
}

function TripDetail({ t, trip, onEdit }: { t: TripsApi; trip: Trip; onEdit: () => void }) {
  const mem = useMemories();
  const [memory, setMemory] = useState<Memory | null>(null);
  const [txns, setTxns] = useState<Txn[] | null>(null);
  const items = t.items.filter((i) => i.trip_id === trip.id);
  const p = tripProgress(items);
  const phase = tripPhase(trip, t.today);
  const spend = txns ? tripSpend(trip, txns) : null;

  // Money: what's been spent toward it (only shown here; Money is never sent anywhere).
  useEffect(() => {
    if (!trip.start_on || trip.budget === null) return;
    let live = true;
    t.supabase
      .from("transactions")
      .select("posted_on, category, amount")
      .gte("posted_on", addDays(trip.start_on, -120))
      .lte("posted_on", trip.end_on ?? trip.start_on)
      .then(({ data, error }) => live && setTxns(error ? null : ((data ?? []) as Txn[]).map((x) => ({ ...x, amount: Number(x.amount) }))));
    return () => {
      live = false;
    };
  }, [t.supabase, trip.start_on, trip.end_on, trip.budget]);

  const makeMemory = async () => {
    const { data, error } = await t.supabase
      .from("memories")
      .insert({ ...tripMemory(trip), user_id: t.userId })
      .select("*")
      .single();
    if (error || !data) return;
    await t.supabase.from("trips").update({ memory_id: data.id }).eq("id", trip.id);
    await Promise.all([t.load(), mem.reload()]);
    setMemory(data as Memory); // straight to adding photos
  };
  const openMemory = () => {
    const m = mem.memories.find((x) => x.id === trip.memory_id);
    if (m) setMemory(m);
  };

  return (
    <div className="space-y-4">
      <section className="card space-y-2 p-4" aria-label="Trip">
        <div className="flex flex-wrap items-start gap-2">
          <div className="mr-auto">
            <h2 className="text-2xl font-semibold">{trip.destination}</h2>
            <p className="text-stone-500">
              {trip.start_on ? `${dateRange(trip.start_on, trip.end_on)} · ` : ""}
              {tripWhen(trip, t.today)}
              {trip.people.length ? ` · with ${trip.people.join(", ")}` : ""}
            </p>
          </div>
          <button className="btn-ghost text-sm" onClick={onEdit}>
            Edit
          </button>
        </div>
        {trip.notes && <p className="whitespace-pre-line text-sm">{trip.notes}</p>}
        <div className="flex flex-wrap gap-2 pt-1">
          {trip.memory_id ? (
            <button className="btn-outline" onClick={openMemory}>
              📸 Open the memory
            </button>
          ) : (
            phase !== "planning" && (
              <button className="btn-primary" onClick={makeMemory}>
                Make it a memory
              </button>
            )
          )}
        </div>
      </section>

      {trip.budget !== null && (
        <section className="card space-y-2 p-4" aria-label="Budget">
          <div className="flex items-center gap-2">
            <H2>Budget</H2>
            <Link href="/money" className="ml-auto inline-flex min-h-11 items-center px-1 text-sm text-stone-500 underline">
              Money
            </Link>
          </div>
          {spend ? (
            <>
              <p>
                <span className="tnum text-2xl font-semibold">{money(spend.total)}</span>
                <span className="text-stone-500"> of {money(trip.budget)}</span>
                {spend.total > trip.budget && (
                  <span className="ml-2 text-sm font-medium text-red-700">over by {money(spend.total - trip.budget)}</span>
                )}
              </p>
              <div className="h-2 rounded-full bg-stone-200 dark:bg-stone-700">
                <div
                  className={`h-2 rounded-full ${spend.total > trip.budget ? "bg-red-600" : "bg-green-600"}`}
                  style={{ width: `${Math.min(100, trip.budget ? (spend.total / trip.budget) * 100 : 0)}%` }}
                />
              </div>
              <p className="text-xs text-stone-500">
                {money(spend.before)} booked ahead ({trip.money_category}) · {money(spend.during)} spent while away
              </p>
            </>
          ) : (
            <p>
              <span className="tnum text-2xl font-semibold">{money(trip.budget)}</span>
              <span className="text-sm text-stone-500">
                {" "}
                {trip.start_on ? "· spending shows up here from Money" : "· add dates to track spending"}
              </span>
            </p>
          )}
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Packing t={t} trip={trip} items={items.filter((i) => i.kind === "pack")} progress={`${p.packed}/${p.pack}`} />
        <Todos t={t} trip={trip} items={items.filter((i) => i.kind === "todo")} progress={`${p.done}/${p.todo}`} />
      </div>

      <MemoryForm
        open={memory !== null}
        memory={memory}
        today={t.today}
        urls={mem.urls}
        want={mem.want}
        onSave={mem.save}
        onDelete={async (m) => {
          await mem.remove(m);
          await t.load();
        }}
        onClose={() => setMemory(null)}
      />
    </div>
  );
}

function Packing({ t, trip, items, progress }: { t: TripsApi; trip: Trip; items: TripItem[]; progress: string }) {
  const [title, setTitle] = useState("");
  const [cat, setCat] = useState("Clothes");
  const [msg, setMsg] = useState<string | null>(null);
  const toggle = async (i: TripItem) => {
    await t.supabase.from("trip_items").update({ done: !i.done }).eq("id", i.id);
    await t.load();
  };
  const add = async () => {
    if (!title.trim()) return;
    await t.supabase.from("trip_items").insert({ trip_id: trip.id, kind: "pack", title: title.trim(), category: cat, sort: items.length });
    setTitle("");
    await t.load();
  };
  const startFrom = async () => {
    const src = t.template.length ? t.template : PACK_STARTER;
    const have = new Set(items.map((i) => i.title.toLowerCase()));
    const rows = src
      .filter((x) => !have.has(x.title.toLowerCase()))
      .map((x, n) => ({ trip_id: trip.id, kind: "pack", title: x.title, category: x.category, sort: items.length + n }));
    if (rows.length) await t.supabase.from("trip_items").insert(rows);
    await t.load();
  };
  const others = t.trips
    .filter((x) => x.id !== trip.id && t.items.some((i) => i.trip_id === x.id && i.kind === "pack"))
    .sort((a, b) => (b.start_on ?? b.created_at).localeCompare(a.start_on ?? a.created_at));
  const copyFrom = async (id: string) => {
    const rows = packFrom(t.items.filter((i) => i.trip_id === id), items).map((x, n) => ({ trip_id: trip.id, kind: "pack", title: x.title, category: x.category, sort: items.length + n }));
    if (rows.length) await t.supabase.from("trip_items").insert(rows);
    const src = t.trips.find((x) => x.id === id);
    setMsg(rows.length ? `Added ${rows.length} from ${src?.destination}.` : `You already have everything from ${src?.destination}.`);
    await t.load();
  };
  const saveAsMine = async () => {
    await t.supabase.from("packing_template").delete().eq("user_id", t.userId!);
    const rows = items.map((x, n) => ({ title: x.title, category: x.category, sort: n }));
    if (rows.length) await t.supabase.from("packing_template").insert(rows);
    setMsg(`Saved ${rows.length} items as your list.`);
    await t.load();
  };
  const groups = PACK_CATEGORIES.map((c) => ({ c, list: items.filter((i) => (i.category ?? "Other") === c) }))
    .concat([{ c: "", list: items.filter((i) => i.category && !PACK_CATEGORIES.includes(i.category)) }])
    .filter((g) => g.list.length);
  return (
    <section className="card space-y-3 p-4" aria-label="Packing list">
      <div className="flex items-center gap-2">
        <H2>Packing · {progress}</H2>
        {items.length > 0 && (
          <button className="ml-auto min-h-11 px-1 text-sm text-stone-500 underline" onClick={saveAsMine}>
            Save as my list
          </button>
        )}
      </div>
      {items.length === 0 && (
        <button className="btn-outline w-full" onClick={startFrom}>
          {t.template.length ? `Start from my list (${t.template.length})` : "Start from the starter list"}
        </button>
      )}
      {others.length > 0 && (
        <select className="input w-full text-sm" value="" onChange={(e) => e.target.value && copyFrom(e.target.value)} aria-label="Copy packing from a past trip">
          <option value="">{items.length ? "+ Add what I packed for…" : "Or copy what I packed for…"}</option>
          {others.map((x) => (
            <option key={x.id} value={x.id}>
              {x.destination}
              {x.start_on ? ` (${dateRange(x.start_on, x.end_on)})` : ""} · {t.items.filter((i) => i.trip_id === x.id && i.kind === "pack").length} items
            </option>
          ))}
        </select>
      )}
      {groups.map((g) => (
        <div key={g.c || "more"}>
          <div className="text-xs font-semibold text-stone-500">{g.c || "More"}</div>
          <ul>
            {g.list.map((i) => (
              <li key={i.id} className="flex min-h-10 items-center gap-2">
                <input type="checkbox" className="h-5 w-5" checked={i.done} onChange={() => toggle(i)} aria-label={i.title} />
                <span className={`flex-1 ${i.done ? "text-stone-400 line-through" : ""}`}>{i.title}</span>
                <button
                  className="-my-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-stone-400 hover:bg-stone-100 hover:text-red-600 dark:hover:bg-stone-800"
                  aria-label={`Remove ${i.title}`}
                  onClick={async () => {
                    await t.supabase.from("trip_items").delete().eq("id", i.id);
                    await t.load();
                  }}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div className="flex flex-wrap gap-1">
        <input
          className="input min-w-0 flex-1"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          placeholder="Add to pack"
          aria-label="Add to pack"
        />
        <select className="input w-auto" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category">
          {PACK_CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <button className="btn-outline" onClick={add} disabled={!title.trim()}>
          Add
        </button>
      </div>
      {msg && (
        <p className="text-sm text-stone-500" role="status">
          {msg}
        </p>
      )}
    </section>
  );
}

function Todos({ t, trip, items, progress }: { t: TripsApi; trip: Trip; items: TripItem[]; progress: string }) {
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const add = async () => {
    if (!title.trim()) return;
    await t.supabase
      .from("trip_items")
      .insert({ trip_id: trip.id, kind: "todo", title: title.trim(), due_on: due || null, sort: items.length });
    setTitle("");
    setDue("");
    if (due && due <= t.today) await t.runTasks();
    await t.load();
  };
  return (
    <section className="card space-y-3 p-4" aria-label="To-dos">
      <H2>To-dos · {progress}</H2>
      <ul>
        {items.map((i) => (
          <li key={i.id} className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={i.done}
              aria-label={i.title}
              onChange={async () => {
                await t.supabase.from("trip_items").update({ done: !i.done }).eq("id", i.id);
                await t.load();
              }}
            />
            <span className={`flex-1 ${i.done ? "text-stone-400 line-through" : ""}`}>
              {i.title}
              {i.due_on && (
                <span className="tnum ml-2 text-xs text-stone-500">
                  {prettyDate(i.due_on, t.today)}
                  {t.taskItems.has(i.id) && !i.done ? " · on your list" : ""}
                </span>
              )}
            </span>
            <button
              className="-my-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-stone-400 hover:bg-stone-100 hover:text-red-600 dark:hover:bg-stone-800"
              aria-label={`Remove ${i.title}`}
              onClick={async () => {
                await t.supabase.from("trip_items").delete().eq("id", i.id);
                await t.load();
              }}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-1">
        <input
          className="input min-w-0 flex-1 basis-full sm:basis-auto"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          placeholder="Book the hotel, find a sitter…"
          aria-label="New to-do"
        />
        <input
          className="input w-auto flex-1 sm:flex-none"
          type="date"
          value={due}
          onChange={(e) => setDue(e.target.value)}
          aria-label="Do it on"
        />
        <button className="btn-outline" onClick={add} disabled={!title.trim()}>
          Add
        </button>
      </div>
      <p className="text-xs text-stone-500">A to-do with a date lands on Today that day.</p>
    </section>
  );
}

function TripSheet({
  t,
  trip,
  onClose,
  onSaved,
}: {
  t: TripsApi;
  trip: Partial<Trip>;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const people = usePeopleNames();
  const [dest, setDest] = useState(trip.destination ?? "");
  const [start, setStart] = useState(trip.start_on ?? "");
  const [end, setEnd] = useState(trip.end_on ?? "");
  const [budget, setBudget] = useState(trip.budget != null ? String(trip.budget) : "");
  const [cat, setCat] = useState(trip.money_category ?? "Travel");
  const [withP, setWithP] = useState<string[]>(trip.people ?? []);
  const [notes, setNotes] = useState(trip.notes ?? "");
  const [leave, setLeave] = useState((trip.leave_time ?? "").slice(0, 5));
  const [leaveH, setLeaveH] = useState(trip.leave_min ? String(trip.leave_min / 60) : "2");
  const [back, setBack] = useState((trip.back_time ?? "").slice(0, 5));
  const [backH, setBackH] = useState(trip.back_min ? String(trip.back_min / 60) : "2");
  const [error, setError] = useState<string | null>(null);
  const mins = (h: string) => {
    const n = Number(h);
    return Number.isFinite(n) && n > 0 ? Math.min(1440, Math.max(15, Math.round(n * 60))) : 120;
  };
  const badDates = !!start && !!end && end < start;
  const save = async () => {
    const b = Number(budget.replace(/[$,]/g, ""));
    const row = {
      destination: dest.trim(),
      start_on: start || null,
      end_on: end || start || null,
      budget: budget.trim() && Number.isFinite(b) && b >= 0 ? b : null,
      money_category: cat.trim() || "Travel",
      people: withP,
      notes: notes.trim() || null,
      leave_time: start && leave ? leave : null,
      leave_min: start && leave ? mins(leaveH) : null,
      back_time: start && back ? back : null,
      back_min: start && back ? mins(backH) : null,
    };
    const { data, error } = trip.id
      ? await t.supabase.from("trips").update(row).eq("id", trip.id).select("id").single()
      : await t.supabase.from("trips").insert(row).select("id").single();
    if (error) return setError(error.message);
    await t.load();
    onSaved(data.id as string);
  };
  return (
    <Sheet open onClose={onClose} title={trip.id ? (trip.destination ?? "Trip") : "Plan a trip"}>
      <div className="space-y-3">
        <Field label="Where">
          <input className="input" value={dest} maxLength={120} onChange={(e) => setDest(e.target.value)} placeholder="Door County" />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="From">
            <input className="input" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="To">
            <input className="input" type="date" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>
        {badDates && <p className="text-sm text-red-600">The trip ends before it starts.</p>}
        <div className="grid grid-cols-2 gap-2">
          <Field label="Budget (optional)">
            <input className="input" inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="$800" />
          </Field>
          <Field label="Money category for bookings">
            <input className="input" value={cat} maxLength={60} onChange={(e) => setCat(e.target.value)} />
          </Field>
        </div>
        {start && (
          <Group label="Travel time (optional, blocks out your timeline)">
            <div className="grid gap-2 text-sm">
              <TravelRow label="Leave" day={start} time={leave} setTime={setLeave} hours={leaveH} setHours={setLeaveH} />
              <TravelRow label="Head home" day={end || start} time={back} setTime={setBack} hours={backH} setHours={setBackH} />
            </div>
          </Group>
        )}
        <Group label="Going with">
          <WithPicker people={people} value={withP} onChange={setWithP} />
        </Group>
        <Field label="Notes">
          <textarea
            className="input min-h-20"
            value={notes}
            maxLength={4000}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Where we're staying, ideas…"
          />
        </Field>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-2">
          {trip.id && (
            <button
              className="btn-ghost text-red-600"
              onClick={async () => {
                if (!confirm(`Delete the ${trip.destination} trip? (A memory made from it stays.)`)) return;
                await t.supabase.from("trips").delete().eq("id", trip.id!);
                await t.load();
                onClose();
              }}
            >
              Delete
            </button>
          )}
          <button className="btn-primary flex-1" disabled={!dest.trim() || badDates} onClick={save}>
            Save
          </button>
        </div>
      </div>
    </Sheet>
  );
}

function TravelRow({ label, day, time, setTime, hours, setHours }: { label: string; day: string; time: string; setTime: (v: string) => void; hours: string; setHours: (v: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-20 text-stone-500">{label}</span>
      <input type="time" className="input tnum w-[7.75rem]" value={time} onChange={(e) => setTime(e.target.value)} aria-label={`${label} at`} />
      {time && (
        <>
          <span className="text-stone-500">for</span>
          <select className="input w-auto" value={hours} onChange={(e) => setHours(e.target.value)} aria-label={`${label}: how long`}>
            {["0.5", "1", "1.5", "2", "3", "4", "5", "6", "8", "10", "12"].map((h) => (
              <option key={h} value={h}>
                {h === "0.5" ? "30 min" : `${h} hr`}
              </option>
            ))}
          </select>
          <button type="button" className="text-xs text-stone-500 underline" onClick={() => setTime("")}>
            clear
          </button>
        </>
      )}
      <span className="basis-full text-xs text-stone-400 sm:basis-auto">{prettyDateShort(day)}</span>
    </div>
  );
}
const prettyDateShort = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
