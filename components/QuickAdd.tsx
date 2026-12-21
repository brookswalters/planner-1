"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useData } from "@/components/DataProvider";
import { EventSheet } from "@/components/calendar/EventSheet";
import { Sheet } from "@/components/Sheet";
import { AREA_META } from "@/lib/areas";
import { aislesFor } from "@/lib/grocery-aisles";
import { mondayOf, parseIngredientLine } from "@/lib/meals";
import { supabaseBrowser } from "@/lib/supabase/client";
import { addDays, prettyDate } from "@/lib/time";
import { AREAS, type Area } from "@/lib/types";

type Kind = "task" | "event" | "grocery" | "someday" | "topic";
const KINDS: { id: Kind; label: string }[] = [
  { id: "task", label: "Task" },
  { id: "event", label: "Event" },
  { id: "grocery", label: "Grocery" },
  { id: "someday", label: "Someday" },
  { id: "topic", label: "1 on 1" },
];
// Screens with their own big add box, or where a floating button would sit on top of the work.
const HIDE = ["/search", "/pencil", "/play/cards"];

/** The floating + (and the N key): add a task, event, grocery, Someday item or 1 on 1 topic from any screen. */
export function QuickAdd() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>("task");
  const [event, setEvent] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
      if (typing || e.metaKey || e.ctrlKey || e.altKey || e.key.toLowerCase() !== "n") return;
      if (document.querySelector("[role=dialog]")) return;
      e.preventDefault();
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (HIDE.some((h) => path === h || path.startsWith(h + "/"))) return null;
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label="Quick add (N)"
        title="Quick add (N)"
        className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-30 flex size-14 items-center justify-center rounded-full bg-green-700 text-3xl leading-none text-white shadow-lg shadow-stone-900/20 hover:bg-green-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700 md:bottom-6 md:right-6 print:hidden"
      >
        <span aria-hidden className="-mt-0.5">
          +
        </span>
      </button>
      {open && (
        <QuickAddSheet
          kind={kind}
          setKind={(k) => {
            if (k === "event") {
              setOpen(false);
              setEvent(true);
            } else setKind(k);
          }}
          onClose={() => setOpen(false)}
        />
      )}
      {event && <EventSheet onClose={() => setEvent(false)} />}
    </>
  );
}

function QuickAddSheet({ kind, setKind, onClose }: { kind: Kind; setKind: (k: Kind) => void; onClose: () => void }) {
  const [supabase] = useState(supabaseBrowser);
  const { userId, today, refresh } = useData();
  const [text, setText] = useState("");
  const [area, setArea] = useState<Area>("personal");
  const [when, setWhen] = useState<"today" | "tomorrow" | "date">("today");
  const [date, setDate] = useState(addDays(today, 2));
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const t = setTimeout(() => input.current?.focus(), 50);
    return () => clearTimeout(t);
  }, [kind]);

  const save = async () => {
    const clean = text.trim().slice(0, 200);
    if (!clean || !userId) return;
    setBusy(true);
    setMsg(null);
    let error: { message: string } | null = null;
    let done = "";
    if (kind === "topic") {
      ({ error } = await supabase.from("one_on_one_topics").insert({ user_id: userId, text: clean.slice(0, 300) }));
      done = "Saved for your next 1 on 1 (Work → Wins).";
      window.dispatchEvent(new Event("lifehub:one-on-one"));
    } else if (kind === "grocery") {
      const g = parseIngredientLine(clean);
      const aisle = (await aislesFor(supabase, [g.name])).get(g.name) ?? g.aisle;
      ({ error } = await supabase
        .from("grocery_items")
        .insert({ name: g.name.slice(0, 200), qty: g.qty || null, aisle, auto: false, week_of: mondayOf(today) }));
      done = `Added ${g.name} to groceries.`;
    } else {
      const plan_date = kind === "someday" ? null : when === "today" ? today : when === "tomorrow" ? addDays(today, 1) : date;
      ({ error } = await supabase.from("tasks").insert({ user_id: userId, title: clean, area, plan_date, priority: 2, source: "app" }));
      done = kind === "someday" ? "Saved to Someday." : `Added for ${when === "date" ? prettyDate(date, today) : when}.`;
      await refresh();
    }
    setBusy(false);
    if (error) return setMsg(error.message);
    setText("");
    setMsg(done);
    input.current?.focus();
  };

  return (
    <Sheet open onClose={onClose} title="Quick add">
      <form
        className="space-y-3"
        aria-label="Quick add"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="grid grid-cols-5 gap-1 rounded-xl bg-stone-100 p-1 dark:bg-stone-800" role="group" aria-label="What to add">
          {KINDS.map((k) => (
            <button
              type="button"
              key={k.id}
              aria-pressed={kind === k.id}
              onClick={() => {
                setMsg(null);
                setKind(k.id);
              }}
              className={`min-h-10 rounded-lg text-sm ${kind === k.id ? "bg-white font-semibold shadow-sm dark:bg-stone-950" : "text-stone-600 dark:text-stone-300"}`}
            >
              {k.label}
            </button>
          ))}
        </div>
        <input
          ref={input}
          className="input w-full"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label={kind === "grocery" ? "Grocery item" : kind === "someday" ? "Someday idea" : kind === "topic" ? "1 on 1 topic" : "Task"}
          placeholder={kind === "grocery" ? "2 lb chicken thighs" : kind === "someday" ? "Learn to make pasta" : kind === "topic" ? "Ask about the Q1 roadmap" : "Call the vet"}
          maxLength={200}
        />
        {kind !== "grocery" && (
          <select className="input w-full" value={area} onChange={(e) => setArea(e.target.value as Area)} aria-label="Area">
            {AREAS.map((a) => (
              <option key={a} value={a}>
                {AREA_META[a].label}
              </option>
            ))}
          </select>
        )}
        {kind === "task" && (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="When">
            {(["today", "tomorrow", "date"] as const).map((w) => (
              <button
                type="button"
                key={w}
                aria-pressed={when === w}
                onClick={() => setWhen(w)}
                className={`min-h-10 rounded-full border px-3 text-sm ${when === w ? "border-stone-900 bg-stone-900 text-white dark:border-white dark:bg-white dark:text-stone-900" : "border-stone-300 dark:border-stone-700"}`}
              >
                {w === "today" ? "Today" : w === "tomorrow" ? "Tomorrow" : "Pick a day"}
              </button>
            ))}
            {when === "date" && (
              <input type="date" className="input min-h-10 w-[9.5rem] py-1 text-sm" value={date} min={today} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Day" />
            )}
          </div>
        )}
        {kind === "grocery" && <p className="text-xs text-stone-500">Goes on this week&rsquo;s list. Amounts like &ldquo;2 lb&rdquo; are split out for you.</p>}
        {kind === "topic" && <p className="text-xs text-stone-500">Goes on your list for the next 1 on 1. It stays in the app until you start the 1 on 1 page.</p>}
        {kind === "someday" && <p className="text-xs text-stone-500">No day yet. It waits on the Someday list until you plan it.</p>}
        <button className="btn-primary w-full" disabled={busy || !text.trim()}>
          Add
        </button>
        {msg && (
          <p className="text-sm text-stone-600 dark:text-stone-300" role="status">
            {msg}
          </p>
        )}
      </form>
    </Sheet>
  );
}
