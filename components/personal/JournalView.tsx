"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useData } from "@/components/DataProvider";
import { journalStreak, type JournalEntry } from "@/lib/journal";
import { KIND_META, type Memory } from "@/lib/memories";
import { supabaseBrowser } from "@/lib/supabase/client";
import { addDays, longDate, prettyDate } from "@/lib/time";
import { H2, PersonalPage } from "./shared";

export function JournalView() {
  const [supabase] = useState(supabaseBrowser);
  const { userId, today } = useData();
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [day, setDay] = useState(today);
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    if (!userId) return;
    const { data } = await supabase.from("journal").select("id, day, line, entry").order("day", { ascending: false }).limit(2000);
    setEntries((data ?? []) as JournalEntry[]);
    setLoaded(true);
  }, [supabase, userId]);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const thisMonth = entries.filter((e) => e.day.startsWith(today.slice(0, 7)) && (e.line || e.entry)).length;
  const streak = journalStreak(entries, today);
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return entries.filter((e) => words.every((w) => `${e.line ?? ""} ${e.entry ?? ""}`.toLowerCase().includes(w))).slice(0, q ? 200 : 30);
  }, [entries, q]);

  return (
    <PersonalPage title="Journal">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="space-y-4">
          {loaded && (
            <Editor key={day} day={day} today={today} entry={entries.find((e) => e.day === day) ?? null} onDay={setDay} onSaved={load} />
          )}
          <section className="space-y-2" aria-label="Past entries">
            <div className="flex flex-wrap items-center gap-2">
              <H2>Past entries</H2>
              <input
                className="input ml-auto max-w-xs"
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search your journal"
                aria-label="Search your journal"
              />
            </div>
            {loaded && entries.length === 0 && <p className="card p-4 text-stone-500">Your one line from each Shutdown lands here.</p>}
            <ul className="card divide-y divide-stone-100 dark:divide-stone-800">
              {shown.map((e) => (
                <li key={e.id}>
                  <button className="block w-full px-4 py-3 text-left" onClick={() => setDay(e.day)}>
                    <span className="tnum text-xs text-stone-500">
                      {prettyDate(e.day, today)}
                      {e.day.slice(0, 4) !== today.slice(0, 4) ? `, ${e.day.slice(0, 4)}` : ""}
                    </span>
                    <span className="block">{e.line || <em className="text-stone-500">(longer entry)</em>}</span>
                    {e.entry && <span className="line-clamp-2 block text-sm text-stone-500">{e.entry}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <div className="space-y-4">
          <section className="card grid grid-cols-2 gap-2 p-4" aria-label="Journal stats">
            <div>
              <div className="tnum text-2xl font-semibold">{thisMonth}</div>
              <div className="text-xs text-stone-500">days this month</div>
            </div>
            <div>
              <div className="tnum text-2xl font-semibold">{streak}</div>
              <div className="text-xs text-stone-500">day streak</div>
            </div>
          </section>
          <OnThisDay day={day} entries={entries} />
          <p className="text-xs text-stone-500">Private. The weekly review counts days journaled, never what you wrote.</p>
        </div>
      </div>
    </PersonalPage>
  );
}

function Editor({
  day,
  today,
  entry,
  onDay,
  onSaved,
}: {
  day: string;
  today: string;
  entry: JournalEntry | null;
  onDay: (d: string) => void;
  onSaved: () => void;
}) {
  const [supabase] = useState(supabaseBrowser);
  const [line, setLine] = useState(entry?.line ?? "");
  const [long, setLong] = useState(entry?.entry ?? "");
  const [state, setState] = useState<"idle" | "saving" | "saved" | string>("idle");
  const dirty = line !== (entry?.line ?? "") || long !== (entry?.entry ?? "");
  const save = async () => {
    setState("saving");
    const { error } = await supabase
      .from("journal")
      .upsert(
        { day, line: line.trim() || null, entry: long.trim() || null, updated_at: new Date().toISOString() },
        { onConflict: "user_id,day" },
      );
    if (error) return setState(error.message);
    setState("saved");
    onSaved();
  };
  return (
    <section className="card space-y-3 p-4" aria-label="Entry">
      <div className="flex items-center gap-1">
        <button className="btn-ghost w-11 px-0" onClick={() => onDay(addDays(day, -1))} aria-label="Day before">
          ‹
        </button>
        <h2 className="flex-1 text-center font-semibold">
          {day === today
            ? `Today · ${longDate(day)}`
            : longDate(day) + (day.slice(0, 4) !== today.slice(0, 4) ? `, ${day.slice(0, 4)}` : "")}
        </h2>
        <button className="btn-ghost w-11 px-0" onClick={() => onDay(addDays(day, 1))} disabled={day >= today} aria-label="Day after">
          ›
        </button>
      </div>
      <label className="block">
        <span className="mb-1 block text-sm text-stone-500">One line</span>
        <input
          className="input text-lg"
          value={line}
          maxLength={280}
          onChange={(e) => setLine(e.target.value)}
          placeholder="Good day, tough meeting, Hank got a bath…"
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm text-stone-500">More, if you want</span>
        <textarea
          className="input min-h-40 leading-relaxed"
          value={long}
          maxLength={20000}
          onChange={(e) => setLong(e.target.value)}
          placeholder="Write as much or as little as you like."
        />
      </label>
      <div className="flex items-center gap-2">
        {day !== today && (
          <button className="btn-ghost" onClick={() => onDay(today)}>
            Back to today
          </button>
        )}
        <span className="ml-auto text-sm text-stone-500" role="status">
          {state === "saving" ? "Saving…" : state === "saved" && !dirty ? "Saved ✓" : state !== "idle" && state !== "saved" ? state : ""}
        </span>
        <button className="btn-primary" onClick={save} disabled={!dirty || state === "saving"}>
          Save
        </button>
      </div>
    </section>
  );
}

/** Past years on this date: journal lines and memories. */
function OnThisDay({ day, entries }: { day: string; entries: JournalEntry[] }) {
  const { userId } = useData();
  const [memories, setMemories] = useState<Memory[]>([]);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    supabaseBrowser()
      .from("memories")
      .select("*")
      .lt("happened_on", day)
      .eq("month_day", day.slice(5))
      .order("happened_on", { ascending: false })
      .limit(10)
      .then(({ data }) => live && setMemories((data ?? []) as Memory[]));
    return () => {
      live = false;
    };
  }, [userId, day]);
  const lines = entries.filter((e) => e.day.slice(5) === day.slice(5) && e.day < day && e.line);
  const year = +day.slice(0, 4);
  if (!lines.length && !memories.length) return null;
  return (
    <section className="card space-y-2 p-4" aria-label="On this day in past years">
      <H2>On this day</H2>
      <ul className="space-y-2">
        {lines.map((e) => (
          <li key={e.id} className="flex gap-2">
            <span aria-hidden>📝</span>
            <span>
              {e.line} <span className="text-stone-500">· {year - +e.day.slice(0, 4)}y ago</span>
            </span>
          </li>
        ))}
        {memories.map((m) => (
          <li key={m.id} className="flex gap-2">
            <span aria-hidden>{KIND_META[m.kind].emoji}</span>
            <Link href="/memories" className="-my-2.5 inline-block py-2.5 hover:underline">
              {m.title} <span className="text-stone-500">· {year - +m.happened_on.slice(0, 4)}y ago</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
