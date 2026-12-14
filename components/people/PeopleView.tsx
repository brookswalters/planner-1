"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { countdown, upcomingDates, type Person, type PersonNote } from "@/lib/people";
import { supabaseBrowser } from "@/lib/supabase/client";

/** Everyone, pinned first, each with their next important date. */
export function PeopleView() {
  const supabase = supabaseBrowser();
  const { userId, today } = useData();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [dates, setDates] = useState<PersonNote[]>([]);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [relationship, setRelationship] = useState("");
  const [pinned, setPinned] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    const [p, d] = await Promise.all([
      supabase.from("people").select("*").order("pinned", { ascending: false }).order("name"),
      supabase.from("person_notes").select("*").eq("kind", "important_date"),
    ]);
    setPeople((p.data ?? []) as Person[]);
    setDates((d.data ?? []) as PersonNote[]);
  }, [supabase, userId]);

  useEffect(() => {
    // Fetch on sign-in; state is set after the network answers.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const add = async () => {
    if (!name.trim() || !userId) return;
    const { error: e } = await supabase.from("people").insert({ user_id: userId, name: name.trim().slice(0, 60), relationship: relationship.trim() || null, pinned });
    if (e) return setError(e.message);
    setName("");
    setRelationship("");
    setAdding(false);
    setPinned(false);
    load();
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">People</h1>
        <button className="btn-primary" onClick={() => setAdding(!adding)}>
          {adding ? "Cancel" : "+ Add person"}
        </button>
      </header>
      <p className="text-sm text-stone-500">Private to you. Nothing on these pages is sent to Claude.</p>

      {(adding || people?.length === 0) && (
        <form
          className="card grid gap-2 p-4 sm:grid-cols-[1fr_1fr_auto_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <input className="input" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" autoFocus />
          <input className="input" placeholder="Girlfriend, dad, goddaughter…" value={relationship} onChange={(e) => setRelationship(e.target.value)} aria-label="Relationship" />
          <label className="flex min-h-11 items-center gap-2 px-1 text-sm">
            <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} className="h-5 w-5" /> Pin to top
          </label>
          <button className="btn-primary">Add</button>
          {error && <p className="text-red-600 sm:col-span-4">{error}</p>}
        </form>
      )}

      <ul className="space-y-2">
        {(people ?? []).map((p) => {
          const next = upcomingDates(
            dates.filter((d) => d.person_id === p.id),
            today,
          )[0];
          return (
            <li key={p.id}>
              <Link href={`/people/${p.id}`} className={`card flex min-h-16 items-center gap-3 px-4 py-3 ${p.pinned ? "border-rose-200 dark:border-rose-900" : ""}`}>
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-rose-100 text-lg font-bold text-rose-800 dark:bg-rose-950 dark:text-rose-200">
                  {p.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">
                    {p.name}
                    {p.pinned && <span className="ml-1 text-rose-500" aria-label="pinned">♥</span>}
                  </span>
                  <span className="block truncate text-sm text-stone-500">
                    {[p.relationship, next ? `${next.note.title} ${countdown(next.days)}` : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="text-stone-400" aria-hidden>
                  ›
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
