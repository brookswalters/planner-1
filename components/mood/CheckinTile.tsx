"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ENERGY_WORDS, MOODS, MOOD_WORDS } from "@/lib/habits";
import { ctMinutesOf } from "@/lib/time";
import { useCheckins } from "./useCheckins";

/** Five taps for mood, five for energy. */
export function MoodPicker({ mood, energy, onPick }: { mood: number | null; energy: number | null; onPick: (p: { mood?: number; energy?: number }) => void }) {
  return (
    <div className="space-y-2">
      <div role="group" aria-label="Mood" className="grid grid-cols-5 gap-1">
        {MOODS.map((m, i) => (
          <button
            key={m}
            aria-pressed={mood === i + 1}
            aria-label={`Mood: ${MOOD_WORDS[i]}`}
            onClick={() => onPick({ mood: i + 1 })}
            className={`flex min-h-12 flex-col items-center justify-center rounded-xl border text-xl ${mood === i + 1 ? "border-green-700 bg-green-50 dark:bg-green-950/40" : "border-stone-200 dark:border-stone-700"}`}
          >
            <span aria-hidden>{m}</span>
            <span className="text-[11px] text-stone-500">{MOOD_WORDS[i]}</span>
          </button>
        ))}
      </div>
      <div role="group" aria-label="Energy" className="grid grid-cols-5 gap-1">
        {ENERGY_WORDS.map((w, i) => (
          <button
            key={w}
            aria-pressed={energy === i + 1}
            aria-label={`Energy: ${w}`}
            onClick={() => onPick({ energy: i + 1 })}
            className={`flex min-h-12 flex-col items-center justify-center rounded-xl border text-sm ${energy === i + 1 ? "border-amber-600 bg-amber-50 dark:bg-amber-950/40" : "border-stone-200 dark:border-stone-700"}`}
          >
            <span aria-hidden className="tracking-tighter text-amber-600">
              {"▮".repeat(i + 1)}
            </span>
            <span className="text-[11px] text-stone-500">{w}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Today, from 6pm: a two-tap mood and energy check-in. Folds to a single line once both are in. */
export function CheckinTile() {
  const c = useCheckins(1);
  const [evening, setEvening] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const check = () => setEvening(ctMinutesOf(new Date()) >= 18 * 60);
    const t = setTimeout(check, 0);
    const id = setInterval(check, 60_000);
    return () => {
      clearTimeout(t);
      clearInterval(id);
    };
  }, []);
  if (!c.ready || !c.rows) return null;
  const row = c.rows.find((r) => r.day === c.today);
  const done = row?.mood != null && row?.energy != null;
  if (!evening && !row) return null;
  if (done && !open)
    return (
      <section className="card flex items-center gap-3 p-4" aria-label="Check-in">
        <span className="text-2xl" aria-hidden>
          {MOODS[row!.mood! - 1]}
        </span>
        <span className="min-w-0 flex-1 text-sm text-stone-600 dark:text-stone-300">
          Today: {MOOD_WORDS[row!.mood! - 1].toLowerCase()}, energy {ENERGY_WORDS[row!.energy! - 1].toLowerCase()}.{" "}
          <Link href="/health#mood" className="underline-offset-2 hover:underline">
            See trends
          </Link>
        </span>
        <button className="btn-ghost min-h-10 px-3 text-sm" onClick={() => setOpen(true)}>
          Change
        </button>
      </section>
    );
  return (
    <section className="card space-y-2 p-4" aria-label="Check-in">
      <h2 className="font-semibold">How was today?</h2>
      <MoodPicker
        mood={row?.mood ?? null}
        energy={row?.energy ?? null}
        onPick={async (p) => {
          await c.save(c.today, p);
          const next = { mood: row?.mood ?? null, energy: row?.energy ?? null, ...p };
          if (next.mood != null && next.energy != null) setOpen(false);
        }}
      />
      <p className="text-xs text-stone-500">Private to you. Never sent to Claude.</p>
    </section>
  );
}
