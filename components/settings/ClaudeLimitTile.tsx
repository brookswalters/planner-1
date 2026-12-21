"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { limitState, totalCost } from "@/lib/claude-usage";
import { supabaseBrowser } from "@/lib/supabase/client";
import { ctToISO } from "@/lib/time";

const laterKey = (uid: string) => `lifehub:claude-limit-later:${uid}`;

/** Today: a heads-up once this month's Claude estimate reaches 80% of your limit, and when it's paused. Percent only. */
export function ClaudeLimitTile() {
  const { userId, today } = useData();
  const [st, setSt] = useState<{ pct: number; level: "near" | "over"; paused: boolean } | null>(null);
  const key = (s: { level: string }) => `${today.slice(0, 7)}:${s.level}`;
  useEffect(() => {
    if (!userId) return;
    let live = true;
    void (async () => {
      const sb = supabaseBrowser();
      const { data: set, error } = await sb.from("claude_settings").select("monthly_limit, pause_at_limit").maybeSingle();
      if (error || !set?.monthly_limit) return;
      const { data: rows } = await sb
        .from("claude_usage")
        .select("model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens")
        .gte("at", ctToISO(today.slice(0, 7) + "-01", 0))
        .limit(20000);
      const s = limitState(totalCost(rows ?? []), set.monthly_limit);
      if (!live || !s || s.level === "ok") return;
      if (localStorage.getItem(laterKey(userId)) === `${today.slice(0, 7)}:${s.level}`) return;
      setSt({ pct: s.pct, level: s.level, paused: s.level === "over" && set.pause_at_limit });
    })();
    return () => {
      live = false;
    };
  }, [userId, today]);
  if (!st || !userId) return null;
  const later = () => {
    localStorage.setItem(laterKey(userId), key(st));
    setSt(null);
  };
  return (
    <section className="card p-4" aria-label="Claude limit">
      <p className="font-semibold">{st.level === "over" ? "Claude limit reached" : `Claude: ${st.pct}% of your monthly limit`}</p>
      <p className="mt-1 text-sm text-stone-500">
        {st.paused
          ? "Brain dump, screenshots and the other Claude features are paused until the 1st."
          : st.level === "over"
          ? `You're at ${st.pct}% of this month's limit. Claude features still work.`
          : "Heads-up before you hit it."}
      </p>
      <div className="mt-2 flex gap-2">
        <Link className="btn-outline" href="/settings">
          Settings
        </Link>
        <button className="btn-ghost" onClick={later}>
          Got it
        </button>
      </div>
    </section>
  );
}
