"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useData } from "@/components/DataProvider";
import { MemoryCard } from "@/components/memories/MemoriesView";
import type { Memory } from "@/lib/memories";
import {
  countdown,
  FAVORITE_CATEGORIES,
  giftSummary,
  memoriesWith,
  nextGiftStage,
  occasionLabel,
  OCCASIONS,
  SIZE_CATEGORIES,
  upcomingDates,
  type NoteKind,
  type Person,
  type PersonNote,
} from "@/lib/people";
import { supabaseBrowser } from "@/lib/supabase/client";
import { prettyDate } from "@/lib/time";

type Draft = Partial<Omit<PersonNote, "id" | "created_at">> & { kind: NoteKind; title: string };

const Card = ({ title, action, children, label }: { title: string; action?: ReactNode; children: ReactNode; label?: string }) => (
  <section className="card p-4" aria-label={label ?? title}>
    <div className="mb-2 flex items-baseline justify-between gap-2">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{title}</h2>
      {action}
    </div>
    {children}
  </section>
);

const money = (n: number | null) => (n == null ? "" : `$${Number(n) % 1 ? Number(n).toFixed(2) : Number(n).toFixed(0)}`);

export function PersonView({ id }: { id: string }) {
  const supabase = supabaseBrowser();
  const router = useRouter();
  const { userId, today } = useData();
  const [person, setPerson] = useState<Person | null | undefined>(undefined);
  const [notes, setNotes] = useState<PersonNote[]>([]);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    const [p, n, m] = await Promise.all([
      supabase.from("people").select("*").eq("id", id).maybeSingle(),
      supabase.from("person_notes").select("*").eq("person_id", id).order("created_at"),
      supabase.from("memories").select("*").order("happened_on", { ascending: false }).limit(1000),
    ]);
    setPerson((p.data as Person) ?? null);
    setNotes((n.data ?? []) as PersonNote[]);
    setMemories(m.error ? [] : ((m.data ?? []) as Memory[]));
  }, [supabase, userId, id]);

  useEffect(() => {
    // Fetch on sign-in; state is set after the network answers.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const add = async (d: Draft) => {
    if (!d.title.trim() || !userId) return;
    const { error: e } = await supabase.from("person_notes").insert({ ...d, title: d.title.trim().slice(0, 200), person_id: id, user_id: userId });
    setError(e?.message ?? null);
    load();
  };
  const update = async (noteId: string, patch: Partial<PersonNote>) => {
    setNotes((list) => list.map((x) => (x.id === noteId ? { ...x, ...patch } : x)));
    const { error: e } = await supabase.from("person_notes").update(patch).eq("id", noteId);
    setError(e?.message ?? null);
    if (e) load();
  };
  const remove = async (noteId: string) => {
    setNotes((list) => list.filter((x) => x.id !== noteId));
    await supabase.from("person_notes").delete().eq("id", noteId);
  };
  const of = (k: NoteKind) => notes.filter((n) => n.kind === k);
  const together = useMemo(() => (person ? memoriesWith(person, memories) : []), [person, memories]);

  if (person === undefined) return <div className="mx-auto max-w-3xl text-stone-500">Loading…</div>;
  if (person === null)
    return (
      <div className="mx-auto max-w-3xl">
        <p className="text-stone-500">Not found.</p>
        <Link href="/people" className="underline">
          Back to People
        </Link>
      </div>
    );

  const first = person.nickname || person.name.split(" ")[0];
  const props = { add, update, remove, today, first };

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Header person={person} onSave={async (p) => {
        const { error: e } = await supabase.from("people").update(p).eq("id", id);
        setError(e?.message ?? null);
        load();
      }} onDelete={async () => {
        if (!confirm(`Delete ${person.name} and everything saved about them?`)) return;
        await supabase.from("people").delete().eq("id", id);
        router.push("/people");
      }} />
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
      <div className="grid gap-4 md:grid-cols-2 md:items-start">
        <Dates notes={of("important_date")} {...props} />
        <Gifts notes={of("gift_idea")} {...props} />
        <Favorites notes={notes.filter((n) => n.kind === "favorite" || n.kind === "likes" || n.kind === "dislikes")} {...props} />
        <Sizes notes={of("size")} {...props} />
        <DateIdeas notes={of("date_idea")} {...props} person={person} onLogged={load} />
        <Notes notes={of("note")} {...props} />
      </div>
      <Card title={`Our memories${together.length ? ` · ${together.length}` : ""}`}>
        {together.length === 0 ? (
          <p className="text-stone-500">
            Memories with {first} in them show up here. <Link href="/memories" className="underline">Add one</Link>.
          </p>
        ) : (
          <div className="space-y-2">
            {together.slice(0, 20).map((m) => (
              <MemoryCard key={m.id} m={m} urls={{}} />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

type SectionProps = {
  notes: PersonNote[];
  add: (d: Draft) => Promise<void>;
  update: (id: string, p: Partial<PersonNote>) => Promise<void>;
  remove: (id: string) => Promise<void>;
  today: string;
  first: string;
};

function Header({ person, onSave, onDelete }: { person: Person; onSave: (p: Partial<Person>) => Promise<void>; onDelete: () => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(person.name);
  const [nickname, setNickname] = useState(person.nickname ?? "");
  const [relationship, setRelationship] = useState(person.relationship ?? "");
  const [notes, setNotes] = useState(person.notes ?? "");
  return (
    <header className="space-y-2">
      <Link href="/people" className="text-sm text-stone-500 hover:underline">
        ← People
      </Link>
      {editing ? (
        <div className="card grid gap-2 p-4 sm:grid-cols-3">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" />
          <input className="input" placeholder="Nickname" value={nickname} onChange={(e) => setNickname(e.target.value)} aria-label="Nickname" />
          <input className="input" placeholder="Relationship" value={relationship} onChange={(e) => setRelationship(e.target.value)} aria-label="Relationship" />
          <textarea className="input min-h-16 sm:col-span-3" placeholder="Anything to remember about them" value={notes} onChange={(e) => setNotes(e.target.value)} aria-label="About" />
          <div className="flex gap-2 sm:col-span-3">
            <button className="btn-ghost text-red-600" onClick={onDelete}>
              Delete
            </button>
            <label className="ml-auto flex items-center gap-2 text-sm">
              <input type="checkbox" defaultChecked={person.pinned} onChange={(e) => onSave({ pinned: e.target.checked })} className="h-5 w-5" /> Pinned
            </label>
            <button
              className="btn-primary"
              onClick={async () => {
                await onSave({ name: name.trim() || person.name, nickname: nickname.trim() || null, relationship: relationship.trim() || null, notes: notes.trim() || null });
                setEditing(false);
              }}
            >
              Save
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-start justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold tracking-tight md:text-3xl">
              {person.name}
              {person.nickname && <span className="font-normal text-stone-500"> “{person.nickname}”</span>}
            </h1>
            {person.relationship && <p className="text-stone-500">{person.relationship}</p>}
            {person.notes && <p className="mt-1 max-w-2xl">{person.notes}</p>}
          </div>
          <button className="btn-outline" onClick={() => setEditing(true)}>
            Edit
          </button>
        </div>
      )}
    </header>
  );
}

function Dates({ notes, add, remove, today, first }: SectionProps) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [day, setDay] = useState("");
  const [occasion, setOccasion] = useState("birthday");
  const list = upcomingDates(notes, today);
  return (
    <Card title="Important dates" action={<button className="btn-ghost min-h-9 px-3 text-sm" onClick={() => setOpen(!open)}>{open ? "Cancel" : "+ Add"}</button>}>
      {open && (
        <form
          className="mb-3 grid grid-cols-2 gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!day) return;
            await add({ kind: "important_date", title: title || `${first}'s ${occasionLabel(occasion)?.toLowerCase() ?? "day"}`, happens_on: day, occasion });
            setTitle("");
            setDay("");
            setOpen(false);
          }}
        >
          <select className="input" value={occasion} onChange={(e) => setOccasion(e.target.value)} aria-label="Occasion">
            {OCCASIONS.filter((o) => o.key !== "christmas" && o.key !== "just_because").map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
            <option value="other">Other</option>
          </select>
          <input type="date" className="input" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Date" required />
          <input className="input col-span-2" placeholder={`Title (default: ${first}'s ${occasionLabel(occasion)?.toLowerCase() ?? "day"})`} value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Title" />
          <button className="btn-primary col-span-2 justify-self-start">Save date</button>
          <p className="col-span-2 text-sm text-stone-500">You get a planning task on Today 2 weeks before, and a heads-up 3 days before.</p>
        </form>
      )}
      {list.length === 0 ? (
        <p className="text-stone-500">Birthday, anniversary, their family&apos;s birthdays.</p>
      ) : (
        <ul className="divide-y divide-stone-100 dark:divide-stone-800">
          {list.map(({ note, next, days, turning }) => (
            <li key={note.id} className="flex min-h-12 items-center gap-3 py-1">
              <span className={`tnum w-20 shrink-0 text-sm font-semibold ${days <= 14 ? "text-rose-600 dark:text-rose-400" : "text-stone-500"}`}>{countdown(days)}</span>
              <span className="min-w-0 flex-1">
                {note.title}
                <span className="text-sm text-stone-500">
                  {" "}
                  · {prettyDate(next, today)}
                  {turning ? ` · turns ${turning}` : ""}
                </span>
              </span>
              <button className="btn-ghost min-h-9 px-2 text-xs text-stone-400" onClick={() => remove(note.id)} aria-label={`Delete ${note.title}`}>
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Gifts({ notes, add, update, remove, today }: SectionProps) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [link, setLink] = useState("");
  const [price, setPrice] = useState("");
  const [occasion, setOccasion] = useState("");
  const [showGiven, setShowGiven] = useState(false);
  const s = giftSummary(notes);
  const active = notes.filter((n) => n.status !== "given");
  const given = notes.filter((n) => n.status === "given").sort((a, b) => (b.happens_on ?? "").localeCompare(a.happens_on ?? ""));
  return (
    <Card
      title="Gift ideas"
      action={
        <button className="btn-ghost min-h-9 px-3 text-sm" onClick={() => setOpen(!open)}>
          {open ? "Cancel" : "+ Idea"}
        </button>
      }
    >
      {open && (
        <form
          className="mb-3 grid grid-cols-2 gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const n = Number(price.replace(/[^\d.]/g, ""));
            await add({ kind: "gift_idea", title, link: link.trim() || null, price: price && Number.isFinite(n) ? n : null, occasion: occasion || null, status: "idea" });
            setTitle("");
            setLink("");
            setPrice("");
            setOpen(false);
          }}
        >
          <input className="input col-span-2" placeholder="That candle from Target" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Gift" required />
          <input className="input" type="url" placeholder="Link" value={link} onChange={(e) => setLink(e.target.value)} aria-label="Link" />
          <input className="input" inputMode="decimal" placeholder="Price" value={price} onChange={(e) => setPrice(e.target.value)} aria-label="Price" />
          <select className="input col-span-2" value={occasion} onChange={(e) => setOccasion(e.target.value)} aria-label="Occasion">
            <option value="">Any occasion</option>
            {OCCASIONS.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </select>
          <button className="btn-primary col-span-2 justify-self-start">Save idea</button>
        </form>
      )}
      {active.length === 0 && !open && <p className="text-stone-500">Jot it down the moment they mention something.</p>}
      <ul className="space-y-2">
        {active.map((g) => {
          const next = nextGiftStage(g.status);
          return (
            <li key={g.id} className="flex items-center gap-2 rounded-xl border border-stone-200 px-3 py-2 dark:border-stone-800">
              <div className="min-w-0 flex-1">
                <div className="font-medium">
                  {g.link ? (
                    <a href={g.link} target="_blank" rel="noreferrer" className="underline decoration-stone-300 underline-offset-2">
                      {g.title}
                    </a>
                  ) : (
                    g.title
                  )}
                </div>
                <div className="text-sm text-stone-500">
                  {[g.status === "bought" ? "Bought" : "Idea", money(g.price), occasionLabel(g.occasion)].filter(Boolean).join(" · ")}
                </div>
              </div>
              {next && (
                <button
                  className={g.status === "bought" ? "btn-primary min-h-10 px-3 text-sm" : "btn-outline min-h-10 px-3 text-sm"}
                  onClick={() => update(g.id, { status: next, ...(next === "given" ? { happens_on: today } : {}) })}
                >
                  {next === "bought" ? "Bought" : "Given"}
                </button>
              )}
              <button className="btn-ghost min-h-10 px-2 text-xs text-stone-400" onClick={() => remove(g.id)} aria-label={`Delete ${g.title}`}>
                ✕
              </button>
            </li>
          );
        })}
      </ul>
      {given.length > 0 && (
        <div className="mt-3">
          <button className="text-sm text-stone-500 underline-offset-2 hover:underline" onClick={() => setShowGiven(!showGiven)}>
            {showGiven ? "Hide" : "Show"} gifts given ({given.length}
            {s.spent ? ` · ${money(s.spent)}` : ""})
          </button>
          {showGiven && (
            <ul className="mt-2 divide-y divide-stone-100 text-sm dark:divide-stone-800" aria-label="Gifts given">
              {given.map((g) => (
                <li key={g.id} className="py-2">
                  <div className="flex justify-between gap-2">
                    <span className="font-medium">{g.title}</span>
                    <span className="tnum text-stone-500">{[g.happens_on ? prettyDate(g.happens_on, "") + `, ${g.happens_on.slice(0, 4)}` : null, occasionLabel(g.occasion)].filter(Boolean).join(" · ")}</span>
                  </div>
                  <input
                    className="mt-1 w-full rounded-md bg-transparent text-stone-600 outline-none focus:bg-stone-50 dark:text-stone-400 dark:focus:bg-stone-900"
                    placeholder="How did it land?"
                    defaultValue={g.details ?? ""}
                    onBlur={(e) => e.target.value !== (g.details ?? "") && update(g.id, { details: e.target.value.trim() || null })}
                    aria-label={`How ${g.title} landed`}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}

function Favorites({ notes, add, remove }: SectionProps) {
  const [cat, setCat] = useState("food");
  const [kind, setKind] = useState<"favorite" | "dislikes">("favorite");
  const [title, setTitle] = useState("");
  const favs = notes.filter((n) => n.kind === "favorite" || n.kind === "likes");
  const dislikes = notes.filter((n) => n.kind === "dislikes");
  const groups = FAVORITE_CATEGORIES.map((c) => ({ ...c, items: favs.filter((f) => (f.category ?? "other") === c.key) })).filter((g) => g.items.length);
  return (
    <Card title="Favorites">
      <div className="mb-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Category">
        {FAVORITE_CATEGORIES.map((c) => (
          <button
            key={c.key}
            role="radio"
            aria-checked={cat === c.key && kind === "favorite"}
            onClick={() => {
              setCat(c.key);
              setKind("favorite");
            }}
            className={`min-h-9 rounded-full px-3 text-sm ${cat === c.key && kind === "favorite" ? "bg-rose-600 text-white" : "bg-stone-100 dark:bg-stone-800"}`}
          >
            {c.emoji} {c.label}
          </button>
        ))}
        <button
          role="radio"
          aria-checked={kind === "dislikes"}
          onClick={() => setKind("dislikes")}
          className={`min-h-9 rounded-full px-3 text-sm ${kind === "dislikes" ? "bg-stone-800 text-white dark:bg-white dark:text-stone-900" : "bg-stone-100 dark:bg-stone-800"}`}
        >
          🚫 Not a fan
        </button>
      </div>
      <form
        className="mb-3 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          await add({ kind, title, category: kind === "favorite" ? cat : null });
          setTitle("");
        }}
      >
        <input
          className="input min-w-0 flex-1"
          placeholder={kind === "dislikes" ? "Cilantro, horror movies…" : `Add to ${FAVORITE_CATEGORIES.find((c) => c.key === cat)?.label.toLowerCase()}`}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-label="Favorite"
        />
        <button className="btn-outline">Add</button>
      </form>
      {groups.length === 0 && dislikes.length === 0 ? (
        <p className="text-stone-500">Food, restaurants, drinks, flowers, colors, coffee order…</p>
      ) : (
        <dl className="space-y-2">
          {groups.map((g) => (
            <div key={g.key}>
              <dt className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                {g.emoji} {g.label}
              </dt>
              <dd className="mt-1 flex flex-wrap gap-1.5">
                {g.items.map((f) => (
                  <Chip key={f.id} text={f.title} onRemove={() => remove(f.id)} />
                ))}
              </dd>
            </div>
          ))}
          {dislikes.length > 0 && (
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-stone-500">🚫 Not a fan</dt>
              <dd className="mt-1 flex flex-wrap gap-1.5">
                {dislikes.map((f) => (
                  <Chip key={f.id} text={f.title} onRemove={() => remove(f.id)} muted />
                ))}
              </dd>
            </div>
          )}
        </dl>
      )}
    </Card>
  );
}

function Chip({ text, onRemove, muted }: { text: string; onRemove: () => void; muted?: boolean }) {
  return (
    <span className={`inline-flex min-h-9 items-center gap-1 rounded-full pl-3 pr-1 text-sm ${muted ? "bg-stone-100 text-stone-600 line-through decoration-stone-400 dark:bg-stone-800 dark:text-stone-400" : "bg-rose-50 text-rose-900 dark:bg-rose-950 dark:text-rose-100"}`}>
      {text}
      <button className="flex h-7 w-7 items-center justify-center rounded-full text-xs opacity-50 hover:opacity-100" onClick={onRemove} aria-label={`Remove ${text}`}>
        ✕
      </button>
    </span>
  );
}

function Sizes({ notes, add, update, remove }: SectionProps) {
  const [cat, setCat] = useState("Shirt");
  const [size, setSize] = useState("");
  return (
    <Card title="Sizes">
      <form
        className="mb-3 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!size.trim()) return;
          const existing = notes.find((n) => n.title === cat);
          if (existing) await update(existing.id, { details: size.trim() });
          else await add({ kind: "size", title: cat, details: size.trim() });
          setSize("");
        }}
      >
        <select className="input w-32! shrink-0" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Size type">
          {SIZE_CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <input className="input min-w-16 flex-1" placeholder="M, 7.5, 6…" value={size} onChange={(e) => setSize(e.target.value)} aria-label="Size" />
        <button className="btn-outline">Save</button>
      </form>
      {notes.length === 0 ? (
        <p className="text-stone-500">Clothes, shoes, rings, so gift shopping is easy.</p>
      ) : (
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {notes.map((n) => (
            <div key={n.id} className="group relative rounded-xl bg-stone-50 px-3 py-2 dark:bg-stone-950">
              <dt className="text-xs text-stone-500">{n.title}</dt>
              <dd className="text-lg font-semibold">{n.details}</dd>
              <button className="absolute right-1 top-1 h-7 w-7 text-xs text-stone-400" onClick={() => remove(n.id)} aria-label={`Remove ${n.title} size`}>
                ✕
              </button>
            </div>
          ))}
        </dl>
      )}
    </Card>
  );
}

function DateIdeas({ notes, add, update, remove, today, first, person, onLogged }: SectionProps & { person: Person; onLogged: () => void }) {
  const { userId } = useData();
  const [title, setTitle] = useState("");
  const [showDone, setShowDone] = useState(false);
  const open = notes.filter((n) => n.status !== "done");
  const done = notes.filter((n) => n.status === "done").sort((a, b) => (b.happens_on ?? "").localeCompare(a.happens_on ?? ""));
  const markDone = async (n: PersonNote) => {
    await update(n.id, { status: "done", happens_on: today });
    if (confirm(`Log “${n.title}” as a memory with ${first}?`)) {
      await supabaseBrowser()
        .from("memories")
        .insert({ user_id: userId, happened_on: today, kind: "other", title: n.title, people: [person.nickname || person.name.split(" ")[0]] });
      onLogged();
    }
  };
  return (
    <Card title="Date ideas">
      <form
        className="mb-3 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          await add({ kind: "date_idea", title, status: "idea" });
          setTitle("");
        }}
      >
        <input className="input min-w-0 flex-1" placeholder="Pottery class, that new ramen place…" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Date idea" />
        <button className="btn-outline">Add</button>
      </form>
      <ul>
        {open.map((n) => (
          <li key={n.id} className="flex min-h-12 items-center gap-3">
            <button
              onClick={() => markDone(n)}
              aria-label={`Did ${n.title}`}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-stone-300 dark:border-stone-600"
            />
            <span className="flex-1">{n.title}</span>
            <button className="btn-ghost min-h-9 px-2 text-xs text-stone-400" onClick={() => remove(n.id)} aria-label={`Delete ${n.title}`}>
              ✕
            </button>
          </li>
        ))}
      </ul>
      {open.length === 0 && <p className="text-stone-500">A running list. Check one off when you do it.</p>}
      {done.length > 0 && (
        <div className="mt-2">
          <button className="text-sm text-stone-500 underline-offset-2 hover:underline" onClick={() => setShowDone(!showDone)}>
            {showDone ? "Hide" : "Show"} done ({done.length})
          </button>
          {showDone && (
            <ul className="mt-1 text-sm text-stone-500">
              {done.map((n) => (
                <li key={n.id} className="flex justify-between py-1">
                  <span className="line-through">{n.title}</span>
                  <span>{n.happens_on ? prettyDate(n.happens_on, today) : ""}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}

function Notes({ notes, add, remove }: SectionProps) {
  const [title, setTitle] = useState("");
  return (
    <Card title="Notes">
      <form
        className="mb-3 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          await add({ kind: "note", title });
          setTitle("");
        }}
      >
        <input className="input min-w-0 flex-1" placeholder="Her sister's name is…, allergic to…" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Note" />
        <button className="btn-outline">Add</button>
      </form>
      <ul className="space-y-1.5">
        {notes.map((n) => (
          <li key={n.id} className="flex items-start gap-2">
            <span className="flex-1">{n.title}</span>
            <button className="btn-ghost min-h-8 px-2 text-xs text-stone-400" onClick={() => remove(n.id)} aria-label={`Delete note ${n.title}`}>
              ✕
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
