"use client";
import { useEffect, useRef, useState } from "react";
import { splitSteps, timerClock, timersIn } from "@/lib/cook";

type Ingredient = { qty?: string | null; name: string };
type Running = { id: number; label: string; step: number; endsAt: number; total: number; rang?: boolean };

function chime() {
  try {
    navigator.vibrate?.([300, 150, 300, 150, 300]);
    const ctx = new AudioContext();
    [0, 0.35, 0.7].forEach((t) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.2, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.3);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.3);
    });
  } catch {}
}

/** Full screen, big text, one step at a time. Keeps the screen awake; timers from the step's own times. */
export function CookMode({ title, steps: text, ingredients, onExit }: { title: string; steps: string | null; ingredients: Ingredient[]; onExit: () => void }) {
  const steps = splitSteps(text);
  const [i, setI] = useState(0);
  const [showIng, setShowIng] = useState(false);
  const [have, setHave] = useState<Set<number>>(new Set());
  const [timers, setTimers] = useState<Running[]>([]);
  const [now, setNow] = useState(0);
  const nextId = useRef(1);
  const touchX = useRef<number | null>(null);

  // Keep the screen on while cooking.
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    const get = () => nav.wakeLock?.request("screen").then((l) => (lock = l)).catch(() => {});
    get();
    const again = () => document.visibilityState === "visible" && get();
    document.addEventListener("visibilitychange", again);
    return () => {
      document.removeEventListener("visibilitychange", again);
      lock?.release().catch(() => {});
    };
  }, []);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const t = setTimeout(tick, 0);
    const id = setInterval(tick, 500);
    return () => {
      clearTimeout(t);
      clearInterval(id);
    };
  }, []);

  // Ring once when a timer runs out.
  useEffect(() => {
    const due = timers.filter((t) => !t.rang && t.endsAt <= now);
    if (!due.length) return;
    chime();
    const t = setTimeout(() => setTimers((ts) => ts.map((x) => (due.some((d) => d.id === x.id) ? { ...x, rang: true } : x))), 0);
    return () => clearTimeout(t);
  }, [now, timers]);

  const go = (d: number) => setI((x) => Math.min(Math.max(x + d, 0), Math.max(steps.length - 1, 0)));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === " ") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "Escape") onExit();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const step = steps[i] ?? "";
  const found = timersIn(step);
  const start = (label: string, seconds: number) =>
    setTimers((ts) => [...ts, { id: nextId.current++, label, step: i + 1, endsAt: Date.now() + seconds * 1000, total: seconds }]);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-stone-50 pb-safe pt-safe dark:bg-stone-950"
      role="dialog"
      aria-modal="true"
      aria-label={`Cooking ${title}`}
      onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touchX.current == null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        touchX.current = null;
        if (Math.abs(dx) > 70) go(dx < 0 ? 1 : -1);
      }}
    >
      <header className="flex items-center gap-2 border-b border-stone-200 px-4 py-2 dark:border-stone-800">
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>
        <button className="btn-outline min-h-11" aria-pressed={showIng} onClick={() => setShowIng(!showIng)}>
          Ingredients
        </button>
        <button className="btn-primary min-h-11" onClick={onExit}>
          Done
        </button>
      </header>

      {timers.length > 0 && (
        <div className="flex flex-wrap gap-2 border-b border-stone-200 px-4 py-2 dark:border-stone-800" role="group" aria-label="Timers">
          {timers.map((t) => {
            const left = Math.max(0, Math.ceil((t.endsAt - now) / 1000));
            const up = left === 0;
            return (
              <div
                key={t.id}
                role="timer"
                aria-label={`Step ${t.step} timer, ${up ? "done" : timerClock(left) + " left"}`}
                className={`flex items-center gap-2 rounded-full py-1 pl-3 pr-1 text-sm ${up ? "animate-pulse bg-red-600 text-white" : "bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900"}`}
              >
                <span className="opacity-75">Step {t.step}</span>
                <span className="tnum text-base font-semibold">{up ? "Done!" : timerClock(left)}</span>
                <button className="min-h-9 min-w-9 rounded-full hover:bg-white/15" aria-label={`Clear step ${t.step} timer`} onClick={() => setTimers((ts) => ts.filter((x) => x.id !== t.id))}>
                  ✕
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <main className="flex min-w-0 flex-1 flex-col justify-center overflow-y-auto px-6 py-6 md:px-12">
          {steps.length === 0 ? (
            <p className="text-2xl text-stone-500">This recipe has no steps yet.</p>
          ) : (
            <>
              <div className="mb-3 text-sm font-semibold uppercase tracking-widest text-stone-500">
                Step {i + 1} of {steps.length}
              </div>
              <p className="text-3xl leading-snug md:text-4xl" aria-live="polite">
                {step}
              </p>
              {found.length > 0 && (
                <div className="mt-6 flex flex-wrap gap-2">
                  {found.map((f, k) => (
                    <button key={k} className="btn-outline min-h-12 px-4 text-lg" onClick={() => start(f.label, f.seconds)}>
                      ⏱ Start {f.label}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </main>
        {showIng && (
          <aside className="w-full max-w-xs shrink-0 overflow-y-auto border-l border-stone-200 p-4 max-md:absolute max-md:inset-x-0 max-md:bottom-24 max-md:top-28 max-md:max-w-none max-md:bg-stone-50 dark:border-stone-800 max-md:dark:bg-stone-950" aria-label="Ingredients">
            <ul className="space-y-1">
              {ingredients.map((g, k) => (
                <li key={k}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 text-lg">
                    <input
                      type="checkbox"
                      className="size-5 shrink-0"
                      checked={have.has(k)}
                      onChange={() =>
                        setHave((h) => {
                          const n = new Set(h);
                          if (n.has(k)) n.delete(k);
                          else n.add(k);
                          return n;
                        })
                      }
                    />
                    <span className={have.has(k) ? "text-stone-400 line-through" : ""}>
                      {g.qty && <span className="tnum text-stone-500">{g.qty} </span>}
                      {g.name}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </aside>
        )}
      </div>

      <footer className="grid grid-cols-2 gap-3 border-t border-stone-200 p-4 dark:border-stone-800">
        <button className="btn-outline min-h-14 text-lg" disabled={i === 0} onClick={() => go(-1)}>
          ← Back
        </button>
        <button className="btn-primary min-h-14 text-lg" disabled={i >= steps.length - 1} onClick={() => go(1)}>
          Next →
        </button>
      </footer>
    </div>
  );
}
