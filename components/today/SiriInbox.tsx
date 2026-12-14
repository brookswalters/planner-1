"use client";
import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

type Capture = { id: string; text: string; created_at: string };

/** Things said to Siri / shared from other apps, waiting to go through Organize. */
export function SiriInbox({ onUse }: { onUse: (text: string) => void }) {
  const supabase = supabaseBrowser();
  const [caps, setCaps] = useState<Capture[]>([]);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("captures").select("id, text, created_at").is("processed_at", null).order("created_at").limit(50);
    if (!error) setCaps((data as Capture[]) ?? []);
  }, [supabase]);

  useEffect(() => {
    let ch: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;
    // Load once, then follow new captures live.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    supabase.auth.getSession().then(({ data }) => {
      const uid = data.session?.user.id;
      // Unmounted first (e.g. BrainDump moving columns on iPad): don't open a channel nobody removes.
      if (!uid || cancelled) return;
      ch = supabase
        .channel(`captures-${uid}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "captures", filter: `user_id=eq.${uid}` }, () => load())
        .subscribe();
    });
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      if (ch) supabase.removeChannel(ch);
    };
  }, [supabase, load]);

  if (!caps.length) return null;

  const done = async (ids: string[]) => {
    setCaps((c) => c.filter((x) => !ids.includes(x.id)));
    await supabase.from("captures").update({ processed_at: new Date().toISOString() }).in("id", ids);
  };

  return (
    <div className="mb-2 rounded-xl bg-violet-50 p-3 dark:bg-violet-950/40" aria-label="From Siri">
      <div className="mb-1 flex items-center justify-between">
        <span className="text-sm font-semibold text-violet-800 dark:text-violet-200">From Siri · {caps.length}</span>
        <div className="flex gap-1">
          <button className="btn-ghost min-h-9 px-2 text-sm text-stone-500" onClick={() => done(caps.map((c) => c.id))}>
            Dismiss
          </button>
          <button
            className="min-h-9 rounded-lg bg-violet-600 px-3 text-sm font-semibold text-white"
            onClick={() => {
              onUse(caps.map((c) => c.text).join("\n"));
              done(caps.map((c) => c.id));
            }}
          >
            Add to brain dump
          </button>
        </div>
      </div>
      <ul className="space-y-0.5 text-sm text-stone-700 dark:text-stone-300">
        {caps.map((c) => (
          <li key={c.id} className="truncate">
            “{c.text}”
          </li>
        ))}
      </ul>
    </div>
  );
}
