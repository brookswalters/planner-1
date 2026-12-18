"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { IconSparkle } from "@/components/icons";
import { IncidentCard } from "@/components/work/Oncall";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Incident } from "@/lib/work";
import type { MemoryDraft } from "@/lib/memories";
import { todayCT } from "@/lib/time";
import type { DraftTask } from "@/lib/types";
import { ReviewTray } from "./ReviewTray";
import { SiriInbox } from "./SiriInbox";

const DRAFT_KEY = "lifehub:dump-draft";

/**
 * A plain <textarea> on purpose: iPad Scribble and iOS dictation both work in it
 * without any extra code.
 */
export function BrainDump() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<DraftTask[] | null>(null);
  const [memories, setMemories] = useState<MemoryDraft[]>([]);
  const [groceries, setGroceries] = useState<{ items: string[]; task: boolean }>({ items: [], task: false });
  const [quick, setQuick] = useState(false);
  const [round, setRound] = useState(0); // a fresh tray for each Organize
  const ref = useRef<HTMLTextAreaElement>(null);
  const [supabase] = useState(supabaseBrowser);
  const [hasOncall, setHasOncall] = useState(false);
  const [seen, setSeen] = useState<Incident[] | null>(null);

  // "Seen this before?" only shows for people with an on-call log (a database search, no Claude).
  useEffect(() => {
    let live = true;
    supabase
      .from("oncall_incidents")
      .select("id", { count: "exact", head: true })
      .then(({ count }) => live && setHasOncall((count ?? 0) > 0));
    return () => {
      live = false;
    };
  }, [supabase]);
  const searchSeen = async () => {
    const { data } = await supabase.rpc("oncall_search", { p_text: text, p_limit: 3 });
    setSeen((data ?? []) as Incident[]);
  };

  useEffect(() => {
    // Restore an unsent draft (client-only storage, so it can't be read during SSR).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setText(localStorage.getItem(DRAFT_KEY) ?? "");
  }, []);
  useEffect(() => {
    localStorage.setItem(DRAFT_KEY, text);
  }, [text]);

  const organize = async (claude = false) => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/parse", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, claude }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? `Parse failed (${res.status})`);
      const tasks = (json.tasks ?? []) as DraftTask[];
      const mems = (json.memories ?? []) as MemoryDraft[];
      const groc = (json.groceries ?? []) as string[];
      if (!tasks.length && !mems.length && !groc.length) setError("Didn't find anything to do in that. Try again with a bit more detail?");
      else {
        setDrafts(tasks);
        setMemories(mems);
        setGroceries({ items: groc, task: !!json.groceryTask });
        setQuick(!!json.quick);
        setRound((r) => r + 1);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card p-3" aria-label="Brain dump">
      <SiriInbox
        onUse={(t) => {
          setText((cur) => (cur.trim() ? `${cur.trimEnd()}\n${t}` : t));
          ref.current?.focus();
        }}
      />
      <textarea
        ref={ref}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setSeen(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void organize();
          }
        }}
        placeholder="What's on today?"
        rows={3}
        className="block min-h-24 w-full resize-y rounded-xl bg-transparent p-2 text-lg leading-relaxed outline-none placeholder:text-stone-400"
        aria-label="What's on today?"
      />
      <div className="flex items-center justify-between gap-2 px-1">
        <span className="text-xs text-stone-400">
          Type, dictate, or{" "}
          <Link href="/pencil" className="inline-block py-2.5 font-medium text-stone-600 underline dark:text-stone-300">
            ✏️ write on a page
          </Link>
          . Messy is fine.
        </span>
        {hasOncall && text.trim().length >= 3 && (
          <button className="btn-ghost ml-auto text-sm" onClick={searchSeen}>
            🔎 Seen this before?
          </button>
        )}
        <button className="btn-primary" onClick={() => void organize()} disabled={busy || !text.trim()}>
          <IconSparkle width={18} height={18} className={busy ? "animate-spin" : ""} />
          {busy ? "Organizing…" : "Organize"}
        </button>
      </div>
      {seen && (
        <div className="mt-2 space-y-2" aria-label="From your on-call log">
          {seen.length === 0 ? (
            <p className="text-sm text-stone-500">Nothing like it in your on-call log.</p>
          ) : (
            <>
              <p className="text-sm text-stone-500">
                From your{" "}
                <Link href="/work" className="underline">
                  on-call log
                </Link>
                :
              </p>
              {seen.map((i) => (
                <IncidentCard key={i.id} i={i} today={todayCT()} />
              ))}
            </>
          )}
        </div>
      )}
      {error && <p className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}

      {drafts && (
        <ReviewTray
          key={round}
          tasks={drafts}
          quick={quick}
          asking={busy}
          onAskClaude={() => void organize(true)}
          memories={memories}
          groceries={groceries.items}
          groceryTask={groceries.task}
          onCancel={() => {
            setDrafts(null);
            setMemories([]);
          }}
          onSaved={() => {
            setDrafts(null);
            setMemories([]);
            setText("");
          }}
        />
      )}
    </section>
  );
}
