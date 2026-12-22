"use client";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Sheet } from "@/components/Sheet";
import {
  ROOMS,
  STARTER,
  WEEKDAYS,
  freqLabel,
  isDaily,
  nextWeekday,
  overdueDays,
  resetPicks,
  starterRows,
  turnOf,
  weeklyLoad,
  type Assignee,
  type Unit,
  type UpkeepItem,
} from "@/lib/home";
import { addDays, prettyDate } from "@/lib/time";
import { useHome, type HomeApi } from "./useHome";

const H2 = ({ children }: { children: ReactNode }) => (
  <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{children}</h2>
);

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-stone-500">{label}</span>
      {children}
    </label>
  );
}

/** A labelled group of buttons (a <label> would hand its text to the first button). */
function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <span className="mb-1 block text-sm text-stone-500">{label}</span>
      {children}
    </div>
  );
}

export function HomeView() {
  const h = useHome();
  if (!h.loaded) return <p className="mx-auto max-w-3xl text-stone-500">Loading…</p>;
  if (!h.settings?.set_up_at) return <HomeSetup h={h} />;
  return <HomePage h={h} />;
}

// ---- Setup -------------------------------------------------------------------------------------

function HomeSetup({ h }: { h: HomeApi }) {
  const [roommate, setRoommate] = useState("");
  const [trashDay, setTrashDay] = useState(0);
  const [minutes, setMinutes] = useState("20");
  const [hasDog, setHasDog] = useState<boolean | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void h.supabase
      .from("pets")
      .select("id", { count: "exact", head: true })
      .then(({ count }) => {
        const dog = (count ?? 0) > 0;
        setHasDog(dog);
        if (!dog) setOff(new Set(STARTER.filter((s) => s.hank).map((s) => s.name)));
      });
  }, [h.supabase]);

  const groups = ["Daily", "Weekly", "Monthly", "Seasonal", "Upkeep"] as const;
  const toggle = (name: string) =>
    setOff((o) => {
      const n = new Set(o);
      if (n.has(name)) n.delete(name);
      else n.add(name);
      return n;
    });

  const finish = async () => {
    setBusy(true);
    setError(null);
    const who = roommate.trim() || null;
    const rows = starterRows(
      STARTER.filter((s) => !off.has(s.name)),
      h.today,
      { trashDay, roommate: who },
    );
    const r1 = rows.length ? await h.supabase.from("upkeep_items").insert(rows) : { error: null };
    const r2 = await h.supabase
      .from("home_settings")
      .upsert(
        { clean_minutes: Math.min(240, Math.max(5, Number(minutes) || 20)), roommate: who, set_up_at: new Date().toISOString() },
        { onConflict: "user_id" },
      );
    const err = r1.error?.message ?? r2.error?.message ?? null;
    setBusy(false);
    if (err) return setError(err);
    await h.sync();
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <div className="flex items-baseline justify-between gap-2">
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Set up Home</h1>
          <Link href="/car" className="text-sm text-stone-500 underline-offset-2 hover:underline">
            🚗 Car
          </Link>
        </div>
        <p className="text-stone-500">
          Chores and upkeep that come due turn into Home tasks on Today. Cleaning is spread so a day holds about {minutes || 20} minutes of
          it.
        </p>
      </div>
      <section className="card space-y-3 p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Roommate (optional)">
            <input
              className="input"
              value={roommate}
              onChange={(e) => setRoommate(e.target.value)}
              placeholder="e.g. Austin"
              maxLength={30}
            />
          </Field>
          <Field label="Trash night">
            <select className="input" value={trashDay} onChange={(e) => setTrashDay(Number(e.target.value))}>
              {WEEKDAYS.map((d, i) => (
                <option key={d} value={i}>
                  {d}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Cleaning a day (min)">
            <input
              className="input tnum"
              inputMode="numeric"
              value={minutes}
              onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ""))}
            />
          </Field>
        </div>
        {roommate.trim() && (
          <p className="text-sm text-stone-500">
            Shared spaces (bathroom, floors, trash, kitchen) take turns. When it&apos;s {roommate.trim()}&apos;s turn, the task says so on
            your list.
          </p>
        )}
      </section>
      {groups.map((g) => (
        <section key={g} className="card p-4">
          <H2>{g === "Upkeep" ? "Upkeep" : `${g} cleaning`}</H2>
          <ul className="mt-2 grid gap-1 sm:grid-cols-2">
            {STARTER.filter((s) => s.group === g).map((s) => (
              <li key={s.name}>
                <label className="flex min-h-11 items-center gap-3">
                  <input type="checkbox" className="h-5 w-5" checked={!off.has(s.name)} onChange={() => toggle(s.name)} />
                  <span className="flex-1">
                    {s.name}
                    <span className="tnum ml-1 text-sm text-stone-500">{s.est_min} min</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {hasDog === false && (
        <p className="text-sm text-stone-500">
          Hank&apos;s chores are unticked since you don&apos;t have a dog set up. Pet meds live on the Hank page.
        </p>
      )}
      {error && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
      <button className="btn-primary w-full" disabled={busy} onClick={finish}>
        {busy ? "Setting up…" : `Set up Home (${STARTER.length - off.size} jobs)`}
      </button>
    </div>
  );
}

// ---- Page --------------------------------------------------------------------------------------

type Tab = "due" | "cleaning" | "upkeep";

function HomePage({ h }: { h: HomeApi }) {
  const [tab, setTab] = useState<Tab>("due");
  const [edit, setEdit] = useState<Partial<UpkeepItem> | null>(null);
  const [reset, setReset] = useState(false);
  const [settings, setSettings] = useState(false);
  const roommate = h.settings?.roommate ?? null;
  const today = h.today;

  const due = useMemo(
    () => h.items.filter((i) => i.next_due && i.next_due <= today).sort((a, b) => a.next_due!.localeCompare(b.next_due!)),
    [h.items, today],
  );
  const soon = useMemo(
    () =>
      h.items
        .filter((i) => !isDaily(i) && i.next_due && i.next_due > today && i.next_due <= addDays(today, 7))
        .sort((a, b) => a.next_due!.localeCompare(b.next_due!)),
    [h.items, today],
  );
  const cleaning = h.items.filter((i) => i.category === "cleaning");
  const upkeep = h.items.filter((i) => i.category === "upkeep").sort((a, b) => (a.next_due ?? "").localeCompare(b.next_due ?? ""));
  const onList = cleaning.filter((i) => h.openTasks.has(i.id) && !isDaily(i)).reduce((s, i) => s + i.est_min, 0);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Home</h1>
          <p className="tnum text-sm text-stone-500">
            {onList} of {h.settings?.clean_minutes ?? 20} min of cleaning on today&apos;s list
            {roommate ? ` · sharing with ${roommate}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/car" className="btn-ghost">
            🚗 Car
          </Link>
          <Link href="/house" className="btn-ghost">
            🏡 House hunting
          </Link>
          <Link href="/apartments" className="btn-ghost">
            🏢 Apartments
          </Link>
          <button className="btn-ghost" onClick={() => setSettings(true)}>
            Settings
          </button>
          <button className="btn-primary" onClick={() => setReset(true)}>
            15-minute reset
          </button>
        </div>
      </header>

      <div className="flex gap-1" role="tablist" aria-label="Home sections">
        {(
          [
            ["due", `Due${due.length ? ` (${due.length})` : ""}`],
            ["cleaning", "Cleaning"],
            ["upkeep", "Upkeep"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`btn px-4 ${tab === id ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "text-stone-600 dark:text-stone-400"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "due" && (
        <>
          <section className="card p-4">
            <H2>Due now</H2>
            {due.length === 0 ? (
              <p className="py-3 text-stone-500">Nothing due. The place is in good shape.</p>
            ) : (
              <Rows items={due} h={h} roommate={roommate} onOpen={setEdit} showDue />
            )}
          </section>
          <section className="card p-4">
            <H2>Next 7 days</H2>
            {soon.length === 0 ? (
              <p className="py-3 text-stone-500">Nothing else this week.</p>
            ) : (
              <Rows items={soon} h={h} roommate={roommate} onOpen={setEdit} showDue />
            )}
          </section>
        </>
      )}

      {tab === "cleaning" && (
        <>
          <WeekLoad items={cleaning} />
          {[...ROOMS, null].map((room) => {
            const list = cleaning.filter((i) => (room ? i.room === room : !ROOMS.includes(i.room as (typeof ROOMS)[number])));
            if (!list.length) return null;
            return (
              <section key={room ?? "other"} className="card p-4">
                <H2>{room ?? "Other"}</H2>
                <Rows items={list} h={h} roommate={roommate} onOpen={setEdit} showFreq />
              </section>
            );
          })}
          <button
            className="btn-outline w-full"
            onClick={() => setEdit({ category: "cleaning", unit: "weeks", every_n: 1, est_min: 10, assignee: "me", room: "Kitchen" })}
          >
            Add a cleaning job
          </button>
        </>
      )}

      {tab === "upkeep" && (
        <>
          <section className="card p-4">
            <H2>Upkeep</H2>
            {upkeep.length === 0 ? (
              <p className="py-3 text-stone-500">No upkeep yet.</p>
            ) : (
              <Rows items={upkeep} h={h} roommate={roommate} onOpen={setEdit} showFreq showDue />
            )}
          </section>
          <p className="text-sm text-stone-500">
            Hank&apos;s flea/tick and heartworm are on Hank&apos;s page, so they aren&apos;t repeated here.
          </p>
          <button
            className="btn-outline w-full"
            onClick={() => setEdit({ category: "upkeep", unit: "months", every_n: 3, est_min: 15, assignee: "me" })}
          >
            Add upkeep
          </button>
        </>
      )}

      {edit && <ItemSheet h={h} item={edit} roommate={roommate} onClose={() => setEdit(null)} />}
      {reset && <ResetSheet h={h} roommate={roommate} onClose={() => setReset(false)} />}
      {settings && <SettingsSheet h={h} onClose={() => setSettings(false)} />}
    </div>
  );
}

function meta(i: UpkeepItem, today: string, roommate: string | null, opts: { showDue?: boolean; showFreq?: boolean }) {
  const parts: string[] = [];
  if (i.room && i.category === "cleaning") parts.push(i.room);
  parts.push(`${i.est_min} min`);
  if (opts.showFreq) parts.push(freqLabel(i));
  if (i.season) parts.push(i.season);
  if (opts.showDue && i.next_due) {
    const late = overdueDays(i, today);
    parts.push(late ? `${late} day${late === 1 ? "" : "s"} overdue` : prettyDate(i.next_due, today));
  } else if (opts.showFreq && i.next_due) parts.push(`next ${prettyDate(i.next_due, today).toLowerCase()}`);
  const who = turnOf(i, roommate);
  if (who) parts.push(`${who}'s turn`);
  return parts.join(" · ");
}

function Rows({
  items,
  h,
  roommate,
  onOpen,
  showDue,
  showFreq,
}: {
  items: UpkeepItem[];
  h: HomeApi;
  roommate: string | null;
  onOpen: (i: UpkeepItem) => void;
  showDue?: boolean;
  showFreq?: boolean;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <ul className="divide-y divide-stone-100 dark:divide-stone-800">
      {items.map((i) => (
        <li key={i.id} className="flex min-h-14 items-center gap-3 py-1">
          <button
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
            aria-label={`Done: ${i.name}`}
            disabled={busy === i.id}
            onClick={async () => {
              setBusy(i.id);
              await h.done(i.id);
              setBusy(null);
            }}
          >
            <span className="h-6 w-6 rounded-full border-2 border-rose-500" />
          </button>
          <button className="min-w-0 flex-1 text-left" onClick={() => onOpen(i)}>
            <span className="block truncate font-medium">{i.name}</span>
            <span
              className={`block text-sm ${overdueDays(i, h.today) > 0 && showDue ? "text-red-700 dark:text-red-400" : "text-stone-500"}`}
            >
              {meta(i, h.today, roommate, { showDue, showFreq })}
            </span>
          </button>
          {h.openTasks.has(i.id) && (
            <span className="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-xs text-rose-900 dark:bg-rose-950 dark:text-rose-200">
              On Today
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Minutes of weekly cleaning per weekday: one series, so no legend; the numbers are printed. */
function WeekLoad({ items }: { items: UpkeepItem[] }) {
  const load = weeklyLoad(items);
  const max = Math.max(30, ...load);
  return (
    <section className="card p-4">
      <H2>Weekly jobs, spread over the week</H2>
      <div
        className="mt-3 grid grid-cols-7 gap-2"
        role="img"
        aria-label={`Minutes of weekly cleaning: ${WEEKDAYS.map((d, i) => `${d} ${load[i]}`).join(", ")}`}
      >
        {load.map((m, i) => (
          <div key={i} className="flex flex-col items-center gap-1">
            <span className="tnum text-xs text-stone-600 dark:text-stone-400">{m}</span>
            <div className="flex h-20 w-full items-end">
              <div className="w-full rounded-t bg-rose-500/80" style={{ height: `${(m / max) * 100}%`, minHeight: m ? 3 : 0 }} />
            </div>
            <span className="text-xs text-stone-500">{WEEKDAYS[i]}</span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-stone-500">Minutes per day. Change a job&apos;s day to even it out.</p>
    </section>
  );
}

// ---- Sheets ------------------------------------------------------------------------------------

function ItemSheet({
  h,
  item,
  roommate,
  onClose,
}: {
  h: HomeApi;
  item: Partial<UpkeepItem>;
  roommate: string | null;
  onClose: () => void;
}) {
  const [name, setName] = useState(item.name ?? "");
  const [room, setRoom] = useState(item.room ?? "");
  const [everyN, setEveryN] = useState(String(item.every_n ?? 1));
  const [unit, setUnit] = useState<Unit>(item.unit ?? "weeks");
  const [weekday, setWeekday] = useState<number | null>(item.weekday ?? (item.id ? null : 0));
  const [est, setEst] = useState(String(item.est_min ?? 10));
  const [assignee, setAssignee] = useState<Assignee>(item.assignee ?? "me");
  const [season, setSeason] = useState(item.season ?? "");
  const [nextDue, setNextDue] = useState(item.next_due ?? "");
  const [notes, setNotes] = useState(item.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const cleaning = item.category === "cleaning";

  const save = async () => {
    if (!name.trim()) return setError("Give it a name.");
    const n = Math.max(1, Math.min(520, Number(everyN) || 1));
    const wd = unit === "weeks" ? weekday : null;
    const row = {
      name: name.trim(),
      category: item.category ?? "cleaning",
      room: room || null,
      every_n: n,
      unit,
      weekday: wd,
      est_min: Math.max(1, Math.min(480, Number(est) || 10)),
      assignee: roommate ? assignee : "me",
      season: season.trim() || null,
      notes: notes.trim() || null,
      // A new day for a weekly job moves its next date too, unless the date was changed by hand.
      next_due:
        wd !== null && wd !== (item.weekday ?? null) && nextDue === (item.next_due ?? "")
          ? nextWeekday(h.today, wd)
          : nextDue || (wd !== null ? nextWeekday(h.today, wd) : h.today),
    };
    const { error: e } = item.id
      ? await h.supabase.from("upkeep_items").update(row).eq("id", item.id)
      : await h.supabase.from("upkeep_items").insert({ ...row, sort: 999 });
    if (e) return setError(e.message);
    await h.sync();
    onClose();
  };
  const remove = async () => {
    if (!item.id) return;
    await h.supabase.from("upkeep_items").update({ active: false }).eq("id", item.id);
    await h.supabase.from("tasks").delete().eq("upkeep_id", item.id).in("status", ["todo", "doing"]);
    await h.sync();
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title={item.id ? "Edit" : cleaning ? "New cleaning job" : "New upkeep"}>
      <div className="space-y-3">
        <Field label="Name">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus={!item.id} />
        </Field>
        {cleaning && (
          <Field label="Room">
            <select className="input" value={room} onChange={(e) => setRoom(e.target.value)}>
              <option value="">Other</option>
              {ROOMS.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </Field>
        )}
        <div className="grid grid-cols-3 gap-2">
          <Field label="Every">
            <input
              className="input tnum"
              inputMode="numeric"
              value={everyN}
              onChange={(e) => setEveryN(e.target.value.replace(/\D/g, ""))}
            />
          </Field>
          <Field label="Unit">
            <select className="input" value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>
              <option value="days">days</option>
              <option value="weeks">weeks</option>
              <option value="months">months</option>
            </select>
          </Field>
          <Field label="Minutes">
            <input className="input tnum" inputMode="numeric" value={est} onChange={(e) => setEst(e.target.value.replace(/\D/g, ""))} />
          </Field>
        </div>
        {unit === "weeks" && (
          <Group label="On">
            <div className="flex flex-wrap gap-1">
              {WEEKDAYS.map((d, i) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={weekday === i}
                  onClick={() => setWeekday(weekday === i ? null : i)}
                  className={`min-h-11 min-w-11 rounded-full border px-3 text-sm ${weekday === i ? "border-rose-600 bg-rose-600 text-white" : "border-stone-300 dark:border-stone-700"}`}
                >
                  {d}
                </button>
              ))}
            </div>
          </Group>
        )}
        {roommate && (
          <Field label="Who">
            <select className="input" value={assignee} onChange={(e) => setAssignee(e.target.value as Assignee)}>
              <option value="me">Me</option>
              <option value="roommate">{roommate}</option>
              <option value="rotate">Take turns</option>
            </select>
          </Field>
        )}
        {!cleaning && (
          <Field label="Season (optional)">
            <input
              className="input"
              value={season}
              onChange={(e) => setSeason(e.target.value)}
              placeholder="e.g. fall, before the freeze"
            />
          </Field>
        )}
        <Field label="Next due">
          <input type="date" className="input" value={nextDue} onChange={(e) => setNextDue(e.target.value)} />
        </Field>
        <Field label="Notes">
          <textarea className="input min-h-16" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-2">
          {item.id && (
            <button className="btn-ghost text-red-700" onClick={remove}>
              Delete
            </button>
          )}
          <button className="btn-primary ml-auto" onClick={save}>
            Save
          </button>
        </div>
      </div>
    </Sheet>
  );
}

function ResetSheet({ h, roommate, onClose }: { h: HomeApi; roommate: string | null; onClose: () => void }) {
  // Picked once when the sheet opens, so checking one off doesn't reshuffle the list.
  const [picks] = useState(() => resetPicks(h.items, h.today, 15));
  const [done, setDone] = useState<Set<string>>(new Set());
  const total = picks.reduce((s, i) => s + i.est_min, 0);
  return (
    <Sheet open onClose={onClose} title="15-minute reset">
      {picks.length === 0 ? (
        <p className="py-4 text-stone-500">Nothing overdue fits in 15 minutes. Nice.</p>
      ) : (
        <>
          <p className="tnum mb-2 text-sm text-stone-500">The most overdue jobs that fit: {total} min.</p>
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {picks.map((i) => {
              const on = done.has(i.id);
              return (
                <li key={i.id}>
                  <button
                    className="flex min-h-14 w-full items-center gap-3 text-left"
                    disabled={on}
                    onClick={async () => {
                      setDone((d) => new Set(d).add(i.id));
                      await h.done(i.id);
                    }}
                  >
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-rose-600 bg-rose-600 text-white" : "border-rose-500"}`}
                    >
                      {on ? "✓" : ""}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block ${on ? "text-stone-400 line-through" : "font-medium"}`}>{i.name}</span>
                      <span className="block text-sm text-stone-500">{meta(i, h.today, roommate, { showDue: true })}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <button className="btn-outline mt-3 w-full" onClick={onClose}>
        {done.size === picks.length && picks.length ? "All done" : "Close"}
      </button>
    </Sheet>
  );
}

function SettingsSheet({ h, onClose }: { h: HomeApi; onClose: () => void }) {
  const [minutes, setMinutes] = useState(String(h.settings?.clean_minutes ?? 20));
  const [roommate, setRoommate] = useState(h.settings?.roommate ?? "");
  const save = async () => {
    await h.supabase
      .from("home_settings")
      .update({
        clean_minutes: Math.min(240, Math.max(5, Number(minutes) || 20)),
        roommate: roommate.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", h.userId!);
    await h.reload();
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title="Home settings">
      <div className="space-y-3">
        <Field label="Cleaning a day (minutes, besides daily habits)">
          <input
            className="input tnum"
            inputMode="numeric"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ""))}
          />
        </Field>
        <Field label="Roommate (blank if it's just you)">
          <input className="input" value={roommate} onChange={(e) => setRoommate(e.target.value)} maxLength={30} />
        </Field>
        <button className="btn-primary w-full" onClick={save}>
          Save
        </button>
      </div>
    </Sheet>
  );
}
