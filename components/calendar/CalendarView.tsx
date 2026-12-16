"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useData } from "@/components/DataProvider";
import { TaskSheet } from "@/components/today/TaskSheet";
import { AREA_META } from "@/lib/areas";
import {
  KINDS,
  addMonthsYM,
  buildDays,
  monthGrid,
  monthTitle,
  moveTask,
  ym,
  type CalItem,
  type CalKind,
  type Sources,
} from "@/lib/calendar";
import { supabaseBrowser } from "@/lib/supabase/client";
import { addDays, ctToISO, formatClock, longDate } from "@/lib/time";
import { AREAS, type Area, type Task } from "@/lib/types";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const EMPTY: Sources = { tasks: [], events: [], trips: [], dates: [], money: [] };
const FILTER_KEY = "lifehub:calendar-show";

const KIND_STYLE: Record<Exclude<CalKind, "task" | "due">, string> = {
  event: "bg-stone-200 text-stone-800 dark:bg-stone-700 dark:text-stone-100",
  trip: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
  date: "bg-pink-100 text-pink-900 dark:bg-pink-950 dark:text-pink-200",
  money: "bg-teal-100 text-teal-900 dark:bg-teal-950 dark:text-teal-200",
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

  const grid = useMemo(() => monthGrid(month), [month]);
  const from = grid[0];
  const to = grid[grid.length - 1];

  // Remember which kinds are shown (per device).
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(FILTER_KEY) ?? "null") as CalKind[] | null;
        if (Array.isArray(saved)) setShow(new Set(saved.filter((k) => KINDS.some((x) => x.id === k))));
      } catch {}
    }, 0);
    return () => clearTimeout(t);
  }, []);
  const toggleKind = (k: CalKind) => {
    const next = new Set(show);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    setShow(next);
    localStorage.setItem(FILTER_KEY, JSON.stringify([...next]));
  };

  const load = useCallback(async () => {
    if (!userId) return;
    const startISO = ctToISO(from, 0);
    const endISO = ctToISO(addDays(to, 1), 0);
    const cols = "id, title, area, status, plan_date, start_at, due_at";
    const [planned, due, ev, tr, dt, mo] = await Promise.all([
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
    });
  }, [supabase, userId, from, to]);

  // Load the month, and again when tasks change anywhere (Today, other device).
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load, todayTasks]);

  const days = useMemo(() => buildDays(src, from, to, show), [src, from, to, show]);
  const dayItems = days.get(selected) ?? [];

  const go = (n: number) => {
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
  const moveTo = async (taskId: string, day: string) => {
    const t = src.tasks.find((x) => x.id === taskId);
    if (!t || t.plan_date === day) return;
    const patch = moveTask(t, day, ctToISO);
    setSrc((s) => ({ ...s, tasks: s.tasks.map((x) => (x.id === taskId ? { ...x, ...patch } : x)) }));
    await updateTask(taskId, { ...patch, status: t.status === "done" ? "done" : "todo" } as Partial<Task>);
    await refresh();
    load();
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
        <h1 className="mr-auto min-w-0 truncate text-xl font-bold tracking-tight sm:text-2xl md:text-3xl">{monthTitle(month)}</h1>
        <button className="btn-ghost w-11 px-0 text-xl" onClick={() => go(-1)} aria-label="Previous month">
          ‹
        </button>
        <button className="btn-outline min-h-11 px-3" onClick={jumpToday}>
          Today
        </button>
        <button className="btn-ghost w-11 px-0 text-xl" onClick={() => go(1)} aria-label="Next month">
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

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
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
              return (
                <div
                  key={d}
                  role="gridcell"
                  aria-selected={isSel}
                  aria-label={`${longDate(d)}${items.length ? `, ${items.length} item${items.length > 1 ? "s" : ""}` : ""}`}
                  tabIndex={0}
                  onClick={() => setSelected(d)}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setSelected(d)}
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
                  } ${isSel ? "bg-amber-50 dark:bg-amber-950/30" : ""} ${over === d ? "ring-2 ring-inset ring-green-600" : ""} focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-stone-500`}
                >
                  <div className="mb-0.5 flex justify-end">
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
        </div>

        <section className="card min-w-0 p-4" aria-label="Selected day">
          <h2 className="mb-2 font-semibold">{selected === today ? `Today · ${longDate(selected)}` : longDate(selected)}</h2>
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
                  ) : it.href ? (
                    <Link href={it.href} className={`min-w-0 flex-1 basis-32 truncate ${it.done ? "text-stone-400 line-through" : ""}`}>
                      {it.title}
                    </Link>
                  ) : (
                    <span className="min-w-0 flex-1 basis-32 truncate">{it.title}</span>
                  )}
                  {it.kind === "task" && !it.done && (
                    <input
                      type="date"
                      className="input ml-auto min-h-10 w-[9.5rem] shrink-0 py-1 text-sm"
                      value={selected}
                      onChange={(e) => e.target.value && moveTo(it.taskId!, e.target.value)}
                      aria-label={`Move ${it.title} to`}
                    />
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
          <p className="mt-2 hidden text-xs text-stone-500 md:block">Drag a task to another day to move it.</p>
        </section>
      </div>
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
