"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { upcomingDates, type Person, type PersonNote } from "@/lib/people";
import { supabaseBrowser } from "@/lib/supabase/client";

/** Today: the pinned person's next important date and one date idea. Hidden until someone is pinned. */
export function PeopleTile() {
  const { userId, today } = useData();
  const [person, setPerson] = useState<Person | null>(null);
  const [notes, setNotes] = useState<PersonNote[]>([]);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    (async () => {
      const supabase = supabaseBrowser();
      const { data: p, error } = await supabase.from("people").select("*").eq("pinned", true).order("created_at").limit(1);
      if (!live || error || !p?.length) return;
      const { data: n } = await supabase.from("person_notes").select("*").eq("person_id", p[0].id).in("kind", ["important_date", "date_idea"]);
      if (!live) return;
      setPerson(p[0] as Person);
      setNotes((n ?? []) as PersonNote[]);
    })();
    return () => {
      live = false;
    };
  }, [userId, today]);
  if (!person) return null;
  const next = upcomingDates(notes, today)[0];
  const ideas = notes.filter((n) => n.kind === "date_idea" && n.status !== "done");
  // A different idea each day, without moving around during the day.
  const idea = ideas.length ? ideas[+today.replaceAll("-", "") % ideas.length] : null;
  const first = person.nickname || person.name.split(" ")[0];
  return (
    <Link href={`/people/${person.id}`} className="card block p-4 transition hover:border-stone-300 dark:hover:border-stone-700" aria-label={first}>
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">
        {first} <span className="text-rose-500">♥</span>
      </h2>
      {next ? (
        <p>
          <span className="tnum text-2xl font-bold">{next.days === 0 ? "Today" : next.days}</span>
          {next.days > 0 && <span className="text-stone-500"> day{next.days === 1 ? "" : "s"}</span>} <span>until {next.note.title}</span>
        </p>
      ) : (
        <p className="text-stone-500">Add {first}&apos;s birthday and your anniversary.</p>
      )}
      {idea && <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">Date idea: {idea.title}</p>}
    </Link>
  );
}
