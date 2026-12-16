"use client";
import { useState, type ReactNode } from "react";
import { countdowns, makeCode, surprise, upcomingPlans, type UsItem } from "@/lib/us";
import { formatClock, prettyDate } from "@/lib/time";
import { useUs, type UsApi } from "./useUs";

type OnError = (e: string | null) => void;
const H2 = ({ children }: { children: ReactNode }) => <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{children}</h2>;
const clock = (t: string | null) => (t ? formatClock(+t.slice(0, 2) * 60 + +t.slice(3, 5)) : "");

export function UsView() {
  const u = useUs();
  const [err, setErr] = useState<string | null>(null);

  if (!u.loaded) return <p className="text-stone-500">Loading…</p>;
  if (!u.ready)
    return (
      <div className="mx-auto max-w-xl space-y-3">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Us</h1>
        <p className="card p-4 text-stone-600 dark:text-stone-400">
          Us needs one database update: run <code>supabase/migrations/20270114000000_us.sql</code> in the Supabase SQL editor, then reload.
        </p>
      </div>
    );

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <header>
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{u.paired ? `You & ${u.partner}` : "Us"}</h1>
        <p className="text-sm text-stone-500">
          {u.paired ? "Plans, date ideas, who's handling what, and dates to count down to. Only what's here is shared between you two." : "A space for the two of you."}
        </p>
      </header>
      {err && (
        <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {err}
        </p>
      )}
      {u.paired ? <Paired u={u} onError={setErr} /> : <Pair u={u} onError={setErr} />}
    </div>
  );
}

// ---- Pairing ------------------------------------------------------------------------------------

function Pair({ u, onError }: { u: UsApi; onError: OnError }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const invite = async () => {
    setBusy(true);
    onError(null);
    for (let i = 0; i < 3; i++) {
      const { error } = await u.supabase.from("couples").insert({ invite_code: makeCode() });
      if (!error) break;
      if (!/duplicate|unique/.test(error.message)) {
        onError(error.message);
        break;
      }
    }
    setBusy(false);
    await u.load();
  };
  const join = async () => {
    setBusy(true);
    onError(null);
    const { data, error } = await u.supabase.rpc("us_join", { p_code: code });
    setBusy(false);
    if (error || !data) return onError("That code didn't work. Check it, or ask for a new one.");
    setCode("");
    await u.load();
    await u.refresh();
  };
  const cancel = async () => {
    await u.supabase.from("couples").delete().eq("id", u.couple!.id);
    await u.load();
  };
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="card space-y-3 p-4" aria-label="Invite">
        <H2>Invite your person</H2>
        {u.couple?.invite_code ? (
          <>
            <p className="text-sm text-stone-600 dark:text-stone-400">Send them this code. They open Us in Life Hub on their account and enter it.</p>
            <p className="tnum select-all text-center text-4xl font-bold tracking-[0.3em]" aria-label="Your invite code">
              {u.couple.invite_code}
            </p>
            <button className="btn-ghost w-full text-sm" onClick={cancel}>
              Cancel the invite
            </button>
          </>
        ) : (
          <>
            <p className="text-sm text-stone-600 dark:text-stone-400">
              Make a code, and once they enter it you both get a shared space. Nothing else of yours is shared: not your tasks, lists, money, health or
              anything else.
            </p>
            <button className="btn-primary w-full" disabled={busy} onClick={invite}>
              Make an invite code
            </button>
          </>
        )}
      </section>
      <section className="card space-y-3 p-4" aria-label="Join">
        <H2>Have a code?</H2>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (code.trim()) void join();
          }}
        >
          <input className="input tnum min-w-0 flex-1 uppercase tracking-widest" value={code} maxLength={8} onChange={(e) => setCode(e.target.value)} placeholder="ABC234" aria-label="Invite code" autoCapitalize="characters" />
          <button className="btn-primary" disabled={busy || !code.trim()}>
            Join
          </button>
        </form>
      </section>
    </div>
  );
}

// ---- Together -----------------------------------------------------------------------------------

function Paired({ u, onError }: { u: UsApi; onError: OnError }) {
  const [planFrom, setPlanFrom] = useState<UsItem | null>(null);
  const write = async (p: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await p;
    onError(error?.message ?? null);
    await u.load();
    await u.refresh(); // plans show on Today's timeline
  };
  const unpair = async () => {
    if (!confirm(`Unpair? This deletes everything in Us (plans, ideas, the list and dates) for both of you.`)) return;
    await write(u.supabase.from("couples").delete().eq("id", u.couple!.id));
  };
  return (
    <>
      <div className="grid gap-4 md:grid-cols-2">
        <Countdowns u={u} write={write} />
        <Plans u={u} write={write} from={planFrom} clearFrom={() => setPlanFrom(null)} />
        <Ideas u={u} write={write} onPlan={setPlanFrom} />
        <Handling u={u} write={write} />
      </div>
      <p className="text-center text-xs text-stone-400">
        Only what&apos;s on this page is shared. Plans with a day go on both your calendars.{" "}
        <button className="underline" onClick={unpair}>
          Unpair
        </button>
      </p>
    </>
  );
}
type Write = (p: PromiseLike<{ error: { message: string } | null }>) => Promise<void>;

function Countdowns({ u, write }: { u: UsApi; write: Write }) {
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [yearly, setYearly] = useState(true);
  const list = countdowns(u.dates, u.today);
  return (
    <section className="card min-w-0 space-y-2 p-4" aria-label="Countdowns">
      <H2>Counting down</H2>
      {list.length === 0 && <p className="text-sm text-stone-500">Your anniversary, birthdays, the next trip together…</p>}
      <ul className="space-y-1">
        {list.map(({ d, c }) => (
          <li key={d.id} className="flex min-h-10 items-center gap-2">
            <span className="min-w-0 flex-1 truncate">{d.title}</span>
            <span className={`tnum shrink-0 text-sm ${c.days <= 7 ? "font-semibold text-rose-700 dark:text-rose-300" : "text-stone-500"}`}>{c.label}</span>
            <button className="-my-1.5 h-11 w-11 shrink-0 rounded-full text-stone-400 hover:text-red-600" aria-label={`Remove ${d.title}`} onClick={() => write(u.supabase.from("us_dates").delete().eq("id", d.id))}>
              ✕
            </button>
          </li>
        ))}
      </ul>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim() || !date) return;
          void write(u.supabase.from("us_dates").insert({ title: title.trim(), on_date: date, yearly }));
          setTitle("");
          setDate("");
        }}
      >
        <input className="input min-w-0 flex-1 basis-full sm:basis-0" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="Anniversary" aria-label="What's the date" />
        <input type="date" className="input w-auto" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" />
        <label className="flex items-center gap-1 text-sm text-stone-500">
          <input type="checkbox" checked={yearly} onChange={(e) => setYearly(e.target.checked)} /> Every year
        </label>
        <button className="btn-outline ml-auto min-h-10 px-3">Add</button>
      </form>
    </section>
  );
}

function Plans({ u, write, from, clearFrom }: { u: UsApi; write: Write; from: UsItem | null; clearFrom: () => void }) {
  const [title, setTitle] = useState("");
  const [day, setDay] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [shownFrom, setShownFrom] = useState<string | null>(null);
  if (from && shownFrom !== from.id) {
    setShownFrom(from.id);
    setTitle(from.title);
  }
  const list = upcomingPlans(u.items, u.today);
  const save = () => {
    if (!title.trim()) return;
    const row = { kind: "plan", title: title.trim(), day: day || null, start_time: day && start ? start : null, end_time: day && start && end > start ? end : null };
    void write(from ? u.supabase.from("us_items").update(row).eq("id", from.id) : u.supabase.from("us_items").insert(row));
    setTitle("");
    setDay("");
    setStart("");
    setEnd("");
    clearFrom();
  };
  return (
    <section className="card min-w-0 space-y-2 p-4" aria-label="Plans">
      <H2>Plans</H2>
      {list.length === 0 && <p className="text-sm text-stone-500">Nothing planned yet. Plans with a day show on both your calendars.</p>}
      <ul className="space-y-1">
        {list.map((p) => (
          <li key={p.id} className="flex min-h-10 items-center gap-2">
            <input type="checkbox" className="h-5 w-5" checked={p.done} onChange={() => write(u.supabase.from("us_items").update({ done: true }).eq("id", p.id))} aria-label={`Done: ${p.title}`} />
            <span className="min-w-0 flex-1">
              <span className="block truncate">{p.title}</span>
              <span className="block text-xs text-stone-500">
                {p.day ? `${prettyDate(p.day, u.today)}${p.start_time ? ` · ${clock(p.start_time)}${p.end_time ? `–${clock(p.end_time)}` : ""}` : ""}` : "No day yet"}
              </span>
            </span>
            <button className="-my-1.5 h-11 w-11 shrink-0 rounded-full text-stone-400 hover:text-red-600" aria-label={`Remove ${p.title}`} onClick={() => write(u.supabase.from("us_items").delete().eq("id", p.id))}>
              ✕
            </button>
          </li>
        ))}
      </ul>
      <form
        className="space-y-2 rounded-xl bg-stone-50 p-2 dark:bg-stone-950"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        aria-label="New plan"
      >
        {from && <p className="text-xs text-stone-500">Planning an idea: pick a day.</p>}
        <input className="input w-full" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Dinner at that new place" aria-label="Plan" />
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" className="input w-auto" min={u.today} value={day} onChange={(e) => setDay(e.target.value)} aria-label="Plan day" />
          {day && (
            <>
              <input type="time" className="input tnum w-[7.75rem]" value={start} onChange={(e) => setStart(e.target.value)} aria-label="Plan start" />
              {start && <input type="time" className="input tnum w-[7.75rem]" value={end} onChange={(e) => setEnd(e.target.value)} aria-label="Plan end" />}
            </>
          )}
          <button className="btn-primary ml-auto min-h-10 px-3" disabled={!title.trim()}>
            {from ? "Plan it" : "Add plan"}
          </button>
          {from && (
            <button type="button" className="btn-ghost min-h-10 px-2 text-sm" onClick={() => (setTitle(""), clearFrom())}>
              Cancel
            </button>
          )}
        </div>
      </form>
    </section>
  );
}

function Ideas({ u, write, onPlan }: { u: UsApi; write: Write; onPlan: (i: UsItem) => void }) {
  const [title, setTitle] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const ideas = u.items.filter((i) => i.kind === "idea");
  return (
    <section className="card min-w-0 space-y-2 p-4" aria-label="Date ideas">
      <div className="flex items-center gap-2">
        <H2>Date ideas</H2>
        {ideas.length > 1 && (
          <button className="ml-auto text-sm text-rose-700 underline-offset-2 hover:underline dark:text-rose-300" onClick={() => setPicked(surprise(ideas, picked)?.id ?? null)}>
            🎲 Surprise me
          </button>
        )}
      </div>
      {ideas.length === 0 && <p className="text-sm text-stone-500">Places to try, things to do. Either of you can add one.</p>}
      <ul className="space-y-1">
        {ideas.map((i) => (
          <li key={i.id} className={`flex min-h-10 items-center gap-2 rounded-lg px-1 ${picked === i.id ? "bg-rose-50 ring-2 ring-rose-300 dark:bg-rose-950 dark:ring-rose-700" : ""}`} aria-current={picked === i.id ? "true" : undefined}>
            <span className="min-w-0 flex-1 truncate">{i.title}</span>
            <button className="btn-ghost min-h-9 shrink-0 px-2 text-sm" onClick={() => onPlan(i)}>
              Plan it
            </button>
            <button className="-my-1.5 h-11 w-11 shrink-0 rounded-full text-stone-400 hover:text-red-600" aria-label={`Remove ${i.title}`} onClick={() => write(u.supabase.from("us_items").delete().eq("id", i.id))}>
              ✕
            </button>
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          void write(u.supabase.from("us_items").insert({ kind: "idea", title: title.trim() }));
          setTitle("");
        }}
      >
        <input className="input min-w-0 flex-1" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Try the ramen place" aria-label="New idea" />
        <button className="btn-outline min-h-10 px-3">Add</button>
      </form>
    </section>
  );
}

function Handling({ u, write }: { u: UsApi; write: Write }) {
  const [title, setTitle] = useState("");
  const [who, setWho] = useState<string>("");
  const partnerId = u.couple!.a === u.userId ? u.couple!.b! : u.couple!.a;
  const name = (id: string | null) => (!id ? "Either" : id === u.userId ? "Me" : u.partner);
  const list = u.items.filter((i) => i.kind === "handle").sort((a, b) => Number(a.done) - Number(b.done));
  return (
    <section className="card min-w-0 space-y-2 p-4" aria-label="Who's handling it">
      <H2>Who&apos;s handling it</H2>
      {list.length === 0 && <p className="text-sm text-stone-500">Book the vet, call the landlord, buy the gift… and whose it is.</p>}
      <ul className="space-y-1">
        {list.map((i) => (
          <li key={i.id} className="flex min-h-10 items-center gap-2">
            <input type="checkbox" className="h-5 w-5" checked={i.done} onChange={() => write(u.supabase.from("us_items").update({ done: !i.done }).eq("id", i.id))} aria-label={`Done: ${i.title}`} />
            <span className={`min-w-0 flex-1 truncate ${i.done ? "text-stone-400 line-through" : ""}`}>{i.title}</span>
            <button
              className={`shrink-0 rounded-full px-2 py-1 text-xs ${i.who === u.userId ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300" : "bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300"}`}
              onClick={() => write(u.supabase.from("us_items").update({ who: i.who === null ? u.userId : i.who === u.userId ? partnerId : null }).eq("id", i.id))}
              aria-label={`${i.title}: ${name(i.who)}. Tap to change`}
            >
              {name(i.who)}
            </button>
            <button className="-my-1.5 h-11 w-11 shrink-0 rounded-full text-stone-400 hover:text-red-600" aria-label={`Remove ${i.title}`} onClick={() => write(u.supabase.from("us_items").delete().eq("id", i.id))}>
              ✕
            </button>
          </li>
        ))}
      </ul>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          void write(u.supabase.from("us_items").insert({ kind: "handle", title: title.trim(), who: who === "me" ? u.userId : who === "them" ? partnerId : null }));
          setTitle("");
        }}
      >
        <input className="input min-w-0 flex-1" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Book the vet" aria-label="New thing to handle" />
        <select className="input w-auto" value={who} onChange={(e) => setWho(e.target.value)} aria-label="Who's on it">
          <option value="">Either</option>
          <option value="me">Me</option>
          <option value="them">{u.partner}</option>
        </select>
        <button className="btn-outline min-h-10 px-3">Add</button>
      </form>
    </section>
  );
}
