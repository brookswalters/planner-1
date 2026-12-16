// Cook mode (pure): a recipe's steps one by one, and the timers each step mentions.

/** Steps from the recipe's text: one per line, with "1.", "Step 2:" and bullets taken off. */
export function splitSteps(text: string | null | undefined): string[] {
  return (text ?? "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:step\s*)?\d+\s*[.):-]\s*|^\s*[-•*]\s+/i, "").trim())
    .filter((l) => l.length > 0 && !/^(steps|instructions|directions|method):?$/i.test(l));
}

const FRAC: Record<string, number> = { "½": 0.5, "¼": 0.25, "¾": 0.75 };

export type StepTimer = { label: string; seconds: number };

/** "Bake 25–30 minutes", "simmer for 1½ hours", "rest 10 min": the times a step asks for (a range uses its top end). */
export function timersIn(step: string): StepTimer[] {
  const out: StepTimer[] = [];
  const re = /(\d+(?:\.\d+)?)?\s*([½¼¾])?(?:\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)\s*([½¼¾])?)?\s*(hours?|hrs?|minutes?|mins?|seconds?|secs?)\b/gi;
  for (const m of step.matchAll(re)) {
    const lo = (m[1] ? Number(m[1]) : 0) + (m[2] ? FRAC[m[2]] : 0);
    const hi = m[3] ? Number(m[3]) + (m[4] ? FRAC[m[4]] : 0) : 0;
    const n = Math.max(lo, hi);
    if (!n) continue;
    const unit = m[5].toLowerCase();
    const mult = unit.startsWith("h") ? 3600 : unit.startsWith("s") ? 1 : 60;
    const seconds = Math.round(n * mult);
    if (seconds < 10 || seconds > 12 * 3600) continue;
    out.push({ label: m[0].trim().replace(/\s+/g, " "), seconds });
  }
  return out;
}

export const timerClock = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
};
