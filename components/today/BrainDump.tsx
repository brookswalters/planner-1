"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { IconSparkle } from "@/components/icons";
import type { MemoryDraft } from "@/lib/memories";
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
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    // Restore an unsent draft (client-only storage, so it can't be read during SSR).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setText(localStorage.getItem(DRAFT_KEY) ?? "");
  }, []);
  useEffect(() => {
    localStorage.setItem(DRAFT_KEY, text);
  }, [text]);

  const organize = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/parse", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? `Parse failed (${res.status})`);
      const tasks = (json.tasks ?? []) as DraftTask[];
      const mems = (json.memories ?? []) as MemoryDraft[];
      if (!tasks.length && !mems.length) setError("Didn't find anything to do in that. Try again with a bit more detail?");
      else {
        setDrafts(tasks);
        setMemories(mems);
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
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            organize();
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
          <Link href="/pencil" className="font-medium text-stone-600 underline dark:text-stone-300">
            ✏️ write on a page
          </Link>
          . Messy is fine.
        </span>
        <button className="btn-primary" onClick={organize} disabled={busy || !text.trim()}>
          <IconSparkle width={18} height={18} className={busy ? "animate-spin" : ""} />
          {busy ? "Organizing…" : "Organize"}
        </button>
      </div>
      {error && <p className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}

      {drafts && (
        <ReviewTray
          tasks={drafts}
          memories={memories}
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
