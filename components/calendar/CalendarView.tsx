"use client";
import { useWorkSchedule } from "@/components/work/useWorkSchedule";
import { workCalendarItems } from "@/lib/workday-calendar";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useData } from "@/components/DataProvider";
import { TaskSheet } from "@/components/today/TaskSheet";
import { EventSheet } from "@/components/calendar/EventSheet";
import { MeetingSheet } from "@/components/calendar/MeetingSheet";
import { ScreenshotImportButton } from "@/components/calendar/ScreenshotImport";
import { RepeatingMeetings } from "@/components/settings/RepeatingMeetings";
import { EventInfoSheet } from "@/components/calendar/EventInfoSheet";
import { WeekView, loadBadge } from "@/components/calendar/WeekView";
import { seriesOfEvent } from "@/lib/event-series";
import { dueRows } from "@/lib/calendar-due";
import type { Car } from "@/lib/car";
import type { Checkup } from "@/lib/checkups";
import type { Doc } from "@/lib/documents";
import type { Provider, Visit } from "@/lib/health";
import type { Pet } from "@/lib/hank";
import type { PetShot } from "@/lib/pet-shots";
import { AREA_META } from "@/lib/areas";
import {
  KINDS,
  addMonthsYM,
  buildDays,
  dayLoad,
  hoursLabel,
  monthGrid,
  monthTitle,
  moveTask,
  ym,
  type CalItem,
  type CalKind,
  type Sources,
} from "@/lib/calendar";
import { supabaseBrowser } from "@/lib/supabase/client";
import { addDays, ctToISO, formatClock, longDate, weekdayIndex } from "@/lib/time";
import { AREAS, type Area, type Task } from "@/lib/types";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const EMPTY: Sources = { tasks: [], events: [], trips: [], dates: [], money: [], sports: [] };
// Kinds added after people saved their filter: shown unless they've turned them off since.
const LATER_KINDS: CalKind[] = ["sports", "renew"];
const FILTER_KEY = "lifehub:calendar-show";
const VIEW_KEY = "lifehub:calendar-view";
const weekOf = (d: string) => addDays(d, -weekdayIndex(d));
const short = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });

const KIND_STYLE: Record<Exclude<CalKind, "task" | "due">, string> = {
  event: "bg-stone-200 text-stone-800 dark:bg-stone-700 dark:text-stone-100",
  trip: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
  date: "bg-pink-100 text-pink-900 dark:bg-pink-950 dark:text-pink-200",
  money: "bg-teal-100 text-teal-900 dark:bg-teal-950 dark:text-teal-200",
  sports: "bg-lime-100 text-lime-900 dark:bg-lime-950 dark:text-lime-200",
  renew: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
};
const chipClass = (it: CalItem) =>
  it.kind === "task" || it.kind === "due"
    ? `${AREA_META[it.area ?? "personal"].chip} ${it.kind === "due" ? "ring-1 ring-inset ring-red-400" : ""}`
    : KIND_STYLE[it.kind];
const dotClass = (it: CalItem) =>
  it.kind === "task" || it.kind === "due"
    ? AREA_META[it.area ?? "personal"].dot
    : it.kind === "event"
      ? "bg-stone-400"
      : it.kind === "trip"
        ? "bg-sky-500"
        : it.kind === "date"
          ? "bg-pink-500"
          : it.kind === "renew"
            ? "bg-amber-500"
            : "bg-teal-500";

export function CalendarView() {
  const [supabase] = useState(supabaseBrowser);
  const { userId, today, tasks: todayTasks, setDone, updateTask, refresh } = useData();
  const [month, setMonth] = useState(() => ym(today));
  const [selected, setSelected] = useState(today);
  const [show, setShow] = useState<Set<CalKind>>(() => new Set(KINDS.map((k) => k.id)));
  const [src, setSrc] = useState<Sources>(EMPTY);
  const [openTask, setOpenTask] = useState<Task | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [view, setView] = useState<"month" | "week">("month");
  const [moving, setMoving] = useState<{ taskId: string; title: string } | null>(null);
  const [newEvent, setNewEvent] = useState(false);
  const [meeting, setMeeting] = useState<{ seriesId: string; day: string } | null>(null);
  const [info, setInfo] = useState<{ title: string; day: string; when: string | null } | null>(null);

  const grid = useMemo(() => monthGrid(month), [month]);
  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekOf(selected), i)), [selected]);
  const from = view === "week" ? week[0] : grid[0];
  const to = view === "week" ? week[6] : grid[grid.length - 1];

  // Remember which kinds are shown (per device).
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(FILTER_KEY) ?? "null") as CalKind[] | null;
        const seen = JSON.parse(localStorage.getItem(FILTER_KEY + ":known") ?? "[]") as CalKind[];
        if (Array.isArray(saved))
          setShow(new Set([...saved.filter((k) => KINDS.some((x) => x.id === k)), ...LATER_KINDS.filter((k) => !seen.includes(k))]));
      } catch {}
      if (localStorage.getItem(VIEW_KEY) === "week") setView("week");
    }, 0);
    return () => clearTimeout(t);
  }, []);
  const toggleKind = (k: CalKind) => {
    const next = new Set(show);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    setShow(next);
    localStorage.setItem(FILTER_KEY, JSON.stringify([...next]));
    localStorage.setItem(FILTER_KEY + ":known", JSON.stringify(KINDS.map((x) => x.id)));
  };
  const pickView = (v: "month" | "week") => {
    setView(v);
    localStorage.setItem(VIEW_KEY, v);
    if (v === "month") setMonth(ym(selected));
  };

  const load = useCallback(async () => {
    if (!userId) return;
    const startISO = ctToISO(from, 0);
    const endISO = ctToISO(addDays(to, 1), 0);
    const cols = "id, title, area, status, plan_date, start_at, due_at, duration_min";
    const [planned, due, ev, tr, dt, mo, dr, co, docs, cars, provs, visits, checks, shots, pets] = await Promise.all([
      supabase.from("tasks").select(cols).gte("plan_date", from).lte("plan_date", to).neq("status", "dropped").limit(2000),
      supabase.from("tasks").select(cols).gte("due_at", startISO).lt("due_at", endISO).neq("status", "dropped").limit(500),
      supabase
        .from("events_cache")
        .select("id, title, start_at, end_at, all_day, calendar")
        .lt("start_at", endISO)
        .gte("end_at", startISO)
        .limit(2000),
      supabase.from("trips").select("id, destination, start_on, end_on").lte("start_on", to).limit(200),
      supabase
        .from("person_notes")
        .select("id, title, occasion, happens_on, people(name)")
        .eq("kind", "important_date")
        .not("happens_on", "is", null)
        .limit(500),
      supabase.from("money_entries").select("id, name, on_date, amount, kind, done").gte("on_date", from).lte("on_date", to).limit(1000),
      supabase.from("fantasy_leagues").select("id, name, draft_at").gte("draft_at", startISO).lt("draft_at", endISO).limit(50),
      supabase.from("sports_contests").select("id, name, deadline").neq("status", "done").gte("deadline", startISO).lt("deadline", endISO).limit(100),
      // Renewals & check-ups: each on its next due date. Tables that don't exist yet just mean nothing to show.
      supabase.from("documents").select("id, kind, title, expires_on").gte("expires_on", from).lte("expires_on", to).limit(500),
      supabase.from("cars").select("id, name, active, registration_due, inspection_due, insurance_renews").eq("active", true),
      supabase.from("health_providers").select("*").not("checkup_every_months", "is", null),
      supabase.from("health_visits").select("id, provider_id, visit_on, visit_time, reason, notes, task_id").not("provider_id", "is", null).order("visit_on", { ascending: false }).limit(500),
      supabase.from("health_checkups").select("id, name, every_months, last_on, notes"),
      supabase.from("pet_shots").select("*"),
      supabase.from("pets").select("id, name, species"),
    ]);
    const byId = new Map<string, Sources["tasks"][number]>();
    for (const t of [...(planned.data ?? []), ...(due.data ?? [])] as Sources["tasks"]) byId.set(t.id, t);
    setSrc({
      tasks: [...byId.values()],
      // Trip days are drawn from trips below; their all-day calendar copies (for Today and the brain dump) would double them.
      events: ((ev.data ?? []) as Sources["events"]).filter((e) => !(e.all_day && e.id.startsWith("trip|"))),
      trips: ((tr.data ?? []) as Sources["trips"]).filter((t) => (t.end_on ?? t.start_on ?? "") >= from),
      dates: (
        (dt.data ?? []) as unknown as {
          id: string;
          title: string;
          occasion: string | null;
          happens_on: string;
          people: { name: string } | null;
        }[]
      ).map((r) => ({
        id: r.id,
        title: r.title,
        occasion: r.occasion,
        happens_on: r.happens_on,
        person: r.people?.name ?? null,
      })),
      money: ((mo.data ?? []) as Sources["money"]).map((m) => ({ ...m, amount: Number(m.amount) })),
      // Before the Sports update is run these tables don't exist: the errors just mean nothing to show.
      renew: dueRows(
        {
          docs: (docs.data ?? []) as Doc[],
          cars: (cars.data ?? []) as Car[],
          providers: (provs.data ?? []) as Provider[],
          visits: (visits.data ?? []) as Visit[],
          checkups: (checks.data ?? []) as Checkup[],
          petShots: (shots.data ?? []) as PetShot[],
          pets: (pets.data ?? []) as Pet[],
        },
        from,
        to,
        today,
      ),
      sports: [
        ...((dr.data ?? []) as { id: string; name: string; draft_at: string }[]).map((l) => ({ id: `d${l.id}`, title: `🏈 Draft: ${l.name}`, at: l.draft_at })),
        ...((co.data ?? []) as { id: string; name: string; deadline: string }[]).map((c) => ({ id: `c${c.id}`, title: `🏆 Picks due: ${c.name}`, at: c.deadline })),
      ],
    });
  }, [supabase, userId, from, to, today]);

  // Load the month, and again when tasks change anywhere (Today, other device).
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load, todayTasks]);

  const sched = useWorkSchedule();
  const days = useMemo(
    () => buildDays({ ...src, work: sched.ready ? workCalendarItems(sched.s, from, to) : [] }, from, to, show),
    [src, from, to, show, sched.s, sched.ready],
  );
  const dayItems = days.get(selected) ?? [];

  const go = (n: number) => {
    if (view === "week") {
      const d = addDays(selected, 7 * n);
      setSelected(d);
      setMonth(ym(d));
      return;
    }
    const m = addMonthsYM(month, n);
    setMonth(m);
    setSelected(m === ym(today) ? today : m + "-01");
  };
  const jumpToday = () => {
    setMonth(ym(today));
    setSelected(today);
  };

  const fullTask = async (id: string) => {
    const { data } = await supabase.from("tasks").select("*").eq("id", id).single();
    if (data) setOpenTask(data as Task);
  };
  const toggleDone = async (it: CalItem) => {
    if (!it.taskId) return;
    setSrc((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === it.taskId ? { ...t, status: it.done ? "todo" : "done" } : t)) }));
    await setDone(it.taskId, !it.done);
    load();
  };
  const moveTo = async (taskId: string, day: string, min?: number | null) => {
    const t = src.tasks.find((x) => x.id === taskId);
    if (!t) return;
    if (min === undefined && t.plan_date === day) return;
    const patch = min === undefined ? moveTask(t, day, ctToISO) : { plan_date: day, start_at: min == null ? null : ctToISO(day, min) };
    setSrc((s) => ({ ...s, tasks: s.tasks.map((x) => (x.id === taskId ? { ...x, ...patch } : x)) }));
    await updateTask(taskId, { ...patch, status: t.status === "done" ? "done" : "todo" } as Partial<Task>);
    await refresh();
    load();
  };

  const pickDay = (d: string) => {
    if (moving) {
      const m = moving;
      setMoving(null);
      moveTo(m.taskId, d);
    }
    setSelected(d);
  };
  const openEvent = (it: CalItem) => {
    const ser = it.eventId ? seriesOfEvent(it.eventId) : null;
    if (ser) setMeeting(ser);
    else if (it.eventId) setInfo({ title: it.title, day: it.day, when: it.min != null ? `${formatClock(it.min)}${it.dur ? `–${formatClock(it.min + it.dur)}` : ""}` : "all day" });
  };

  // Quick add on the selected day.
  const [title, setTitle] = useState("");
  const [area, setArea] = useState<Area>("personal");
  const add = async () => {
    if (!title.trim() || !userId) return;
    await supabase
      .from("tasks")
      .insert({ user_id: userId, title: title.trim().slice(0, 200), area, plan_date: selected, priority: 2, source: "app" });
    setTitle("");
    await refresh();
    load();
  };

  return (
    <div className="mx-auto max-w-6xl space-y-3">
      <div className="flex items-center gap-1 sm:gap-2">
        <h1 className="mr-auto min-w-0 truncate text-xl font-bold tracking-tight sm:text-2xl md:text-3xl">
          {view === "week" ? `${short(week[0])} – ${short(week[6])}` : monthTitle(month)}
        </h1>
        <div className="flex rounded-xl border border-stone-300 p-0.5 dark:border-stone-700" role="group" aria-label="View">
          {(["month", "week"] as const).map((v) => (
            <button
              key={v}
              aria-pressed={view === v}
              onClick={() => pickView(v)}
              className={`min-h-10 rounded-lg px-2.5 text-sm sm:px-3 ${view === v ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "text-stone-600 dark:text-stone-300"}`}
            >
              {v === "month" ? "Month" : "Week"}
            </button>
          ))}
        </div>
        <button className="btn-ghost w-11 shrink-0 px-0 text-xl" onClick={() => go(-1)} aria-label={view === "week" ? "Previous week" : "Previous month"}>
          ‹
        </button>
        <button className="btn-outline min-h-11 px-3" onClick={jumpToday}>
          Today
        </button>
        <button className="btn-ghost w-11 shrink-0 px-0 text-xl" onClick={() => go(1)} aria-label={view === "week" ? "Next week" : "Next month"}>
          ›
        </button>
      </div>
      <div className="flex gap-1 overflow-x-auto pb-1" role="group" aria-label="Show on the calendar">
        {KINDS.map((k) => (
          <button
            key={k.id}
            aria-pressed={show.has(k.id)}
            onClick={() => toggleKind(k.id)}
            className={`min-h-10 shrink-0 rounded-full border px-3 text-sm ${show.has(k.id) ? "border-stone-900 bg-stone-900 text-white dark:border-white dark:bg-white dark:text-stone-900" : "border-stone-300 text-stone-500 dark:border-stone-700"}`}
          >
            {k.label}
          </button>
        ))}
      </div>

      {moving && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-green-50 px-3 py-2 text-sm text-green-950 dark:bg-green-950/40 dark:text-green-100" role="status">
          <span className="min-w-0 flex-1 basis-48">
            Tap a day for <strong>{moving.title}</strong>
          </span>
          <input
            type="date"
            className="input min-h-10 w-[9.5rem] py-1 text-sm"
            aria-label={`Move ${moving.title} to`}
            onChange={(e) => e.target.value && pickDay(e.target.value)}
          />
          <button className="btn-ghost min-h-10" onClick={() => setMoving(null)}>
            Cancel
          </button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        {view === "week" ? (
          <WeekView
            days={week}
            items={days}
            today={today}
            selected={selected}
            onSelect={pickDay}
            onOpenTask={fullTask}
            onOpenEvent={openEvent}
            onMove={(id, d, m) => moveTo(id, d, m)}
          />
        ) : (
        <div className="card min-w-0 overflow-hidden p-0" role="grid" aria-label={monthTitle(month)}>
          <div
            className="grid grid-cols-7 border-b border-stone-100 text-center text-xs font-medium uppercase tracking-wide text-stone-500 dark:border-stone-800"
            role="row"
          >
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-2" role="columnheader">
                {w}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {grid.map((d) => {
              const items = days.get(d) ?? [];
              const inMonth = ym(d) === month;
              const isToday = d === today;
              const isSel = d === selected;
              const load = dayLoad(items);
              const badge = loadBadge(load);
              return (
                <div
                  key={d}
                  role="gridcell"
                  aria-selected={isSel}
                  aria-label={`${longDate(d)}${items.length ? `, ${items.length} item${items.length > 1 ? "s" : ""}` : ""}${badge ? `, ${badge.text.toLowerCase()} (${hoursLabel(load)} planned)` : ""}`}
                  tabIndex={0}
                  onClick={() => pickDay(d)}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && pickDay(d)}
                  onDragOver={(e) => {
                    if (!dragging) return;
                    e.preventDefault();
                    setOver(d);
                  }}
                  onDragLeave={() => setOver((o) => (o === d ? null : o))}
                  onDrop={(e) => {
                    e.preventDefault();
                    const id = e.dataTransfer.getData("text/task") || dragging;
                    setOver(null);
                    setDragging(null);
                    if (id) moveTo(id, d);
                  }}
                  className={`min-h-16 cursor-pointer border-b border-r border-stone-100 p-1 text-left align-top outline-none dark:border-stone-800 md:min-h-28 ${
                    inMonth ? "" : "bg-stone-50/60 text-stone-400 dark:bg-stone-900/40"
                  } ${isSel ? "bg-amber-50 dark:bg-amber-950/30" : ""} ${over === d ? "ring-2 ring-inset ring-green-600" : ""} ${moving ? "hover:bg-green-50 dark:hover:bg-green-950/30" : ""} focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-stone-500`}
                >
                  <div className="mb-0.5 flex items-center justify-end gap-1">
                    {badge && (
                      <span className={`mr-auto rounded px-1 text-[10px] font-semibold leading-4 md:text-[11px] ${badge.cls}`} aria-hidden>
                        <span className="md:hidden">{badge.text === "Packed" ? "!!" : "!"}</span>
                        <span className="hidden md:inline">{badge.text}</span>
                      </span>
                    )}
                    <span
                      className={`tnum flex h-7 min-w-7 items-center justify-center rounded-full px-1 text-sm ${isToday ? "bg-green-700 font-semibold text-white" : ""}`}
                    >
                      {Number(d.slice(8))}
                    </span>
                  </div>
                  {/* Phone: dots. Wider: the first few items. */}
                  <div className="flex flex-wrap justify-center gap-0.5 md:hidden" aria-hidden>
                    {items.slice(0, 6).map((it) => (
                      <span key={it.key} className={`h-1.5 w-1.5 rounded-full ${dotClass(it)} ${it.done ? "opacity-40" : ""}`} />
                    ))}
                  </div>
                  <ul className="hidden space-y-0.5 md:block">
                    {items.slice(0, 3).map((it) => (
                      <li
                        key={it.key}
                        draggable={it.kind === "task"}
                        onDragStart={(e) => {
                          if (!it.taskId) return;
                          e.dataTransfer.setData("text/task", it.taskId);
                          e.dataTransfer.effectAllowed = "move";
                          setDragging(it.taskId);
                        }}
                        onDragEnd={() => {
                          setDragging(null);
                          setOver(null);
                        }}
                        className={`truncate rounded px-1 py-0.5 text-xs ${chipClass(it)} ${it.done ? "line-through opacity-50" : ""} ${it.kind === "task" ? "cursor-grab" : ""}`}
                        title={it.title}
                      >
                        {it.min != null && <span className="tnum mr-1 opacity-70">{formatClock(it.min).replace(":00", "")}</span>}
                        {it.title}
                      </li>
                    ))}
                    {items.length > 3 && <li className="px-1 text-xs text-stone-500">+{items.length - 3} more</li>}
                  </ul>
                </div>
              );
            })}
          </div>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-stone-100 px-3 py-2 text-xs text-stone-500 dark:border-stone-800">
            <span>
              <span className="mr-1 rounded bg-amber-100 px-1 font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-200">Busy</span>5+ hours planned
            </span>
            <span>
              <span className="mr-1 rounded bg-red-100 px-1 font-semibold text-red-900 dark:bg-red-950 dark:text-red-200">Packed</span>8+ hours
            </span>
            <span className="hidden sm:inline">Meetings plus tasks still to do (30 min when no length is set).</span>
          </p>
        </div>
        )}

        <section className="card min-w-0 p-4" aria-label="Selected day">
          <div className="mb-2 flex items-center gap-2">
            <h2 className="mr-auto font-semibold">{selected === today ? `Today · ${longDate(selected)}` : longDate(selected)}</h2>
            <button className="btn-outline min-h-10 shrink-0 px-3 text-sm" onClick={() => setNewEvent(true)}>
              + Event
            </button>
          </div>
          {(() => {
            const load = dayLoad(dayItems);
            const badge = loadBadge(load);
            return badge ? (
              <p className={`mb-2 rounded-lg px-2 py-1 text-sm ${badge.cls}`}>
                {badge.text}: about {hoursLabel(load)} of meetings and tasks.{badge.text === "Packed" ? " Think about moving something." : ""}
              </p>
            ) : null;
          })()}
          {dayItems.length === 0 ? (
            <p className="text-stone-500">Nothing here.</p>
          ) : (
            <ul className="divide-y divide-stone-100 dark:divide-stone-800">
              {dayItems.map((it) => (
                <li key={it.key} className="flex min-h-12 flex-wrap items-center gap-x-2 gap-y-1 py-1.5">
                  {it.kind === "task" ? (
                    <input
                      type="checkbox"
                      className="size-5 shrink-0"
                      checked={!!it.done}
                      onChange={() => toggleDone(it)}
                      aria-label={`Done: ${it.title}`}
                    />
                  ) : (
                    <span className={`ml-1.5 mr-1 h-2.5 w-2.5 shrink-0 rounded-full ${dotClass(it)}`} aria-hidden />
                  )}
                  <span className="tnum min-w-9 shrink-0 text-sm text-stone-500">{it.min != null ? formatClock(it.min) : ""}</span>
                  {it.taskId ? (
                    <button
                      className={`min-h-11 min-w-0 flex-1 basis-32 truncate text-left ${it.done ? "text-stone-400 line-through" : ""}`}
                      onClick={() => fullTask(it.taskId!)}
                    >
                      {it.title}
                    </button>
                  ) : it.kind === "event" && it.eventId ? (
                    <button className="min-h-11 min-w-0 flex-1 basis-32 truncate text-left" onClick={() => openEvent(it)}>
                      {it.title}
                    </button>
                  ) : it.href ? (
                    <Link href={it.href} className={`min-w-0 flex-1 basis-32 truncate ${it.done ? "text-stone-400 line-through" : ""}`}>
                      {it.title}
                    </Link>
                  ) : (
                    <span className="min-w-0 flex-1 basis-32 truncate">{it.title}</span>
                  )}
                  {it.kind === "task" && !it.done && (
                    <button
                      className={`btn-outline ml-auto min-h-10 shrink-0 px-3 text-sm ${moving?.taskId === it.taskId ? "border-green-700 text-green-800 dark:text-green-300" : ""}`}
                      aria-pressed={moving?.taskId === it.taskId}
                      aria-label={`Move ${it.title}`}
                      onClick={() => setMoving(moving?.taskId === it.taskId ? null : { taskId: it.taskId!, title: it.title })}
                    >
                      Move
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <form
            className="mt-3 flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <input
              className="input min-w-0 flex-1 basis-40"
              placeholder="Add a task on this day"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="New task"
            />
            <select className="input w-auto" value={area} onChange={(e) => setArea(e.target.value as Area)} aria-label="Area">
              {AREAS.map((a) => (
                <option key={a} value={a}>
                  {AREA_META[a].label}
                </option>
              ))}
            </select>
            <button className="btn-outline">Add</button>
          </form>
          <p className="mt-2 text-xs text-stone-500">
            Tap Move, then a day. <span className="hidden md:inline">Or drag a task onto another day.</span>
          </p>
        </section>
      </div>
      <section className="card p-4" aria-label="Your meetings">
        <h2 className="mb-2 font-semibold">Add or fix meetings</h2>
        <div className="flex flex-wrap gap-2">
          <ScreenshotImportButton className="btn-outline text-sm" label="📷 Outlook screenshot" />
          <ScreenshotImportButton className="btn-outline text-sm" calendar="apple" label="📷 Apple Calendar screenshot" />
          <Link href="/settings#calendars" className="btn-ghost text-sm">
            Calendar links →
          </Link>
        </div>
        <RepeatingMeetings />
      </section>
      {info && <EventInfoSheet event={info} onClose={() => setInfo(null)} />}
      {newEvent && <EventSheet day={selected} onClose={() => setNewEvent(false)} onSaved={load} />}
      {meeting && (
        <MeetingSheet
          seriesId={meeting.seriesId}
          day={meeting.day}
          onClose={() => {
            setMeeting(null);
            load();
          }}
        />
      )}
      <TaskSheet
        task={openTask}
        onClose={() => {
          setOpenTask(null);
          load();
        }}
      />
    </div>
  );
}
