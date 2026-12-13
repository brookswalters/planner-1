import type { Goal, GoalCheckin } from "./types";
import { addDays, daysBetween } from "./time";

export type GoalStats = {
  /** Days since the last slip (or since starting). Counts today once it's checked in as kept. */
  dayCount: number;
  /** Days kept since started_on (elapsed days minus slips), used for "saved so far". */
  daysKept: number;
  savedSoFar: number | null;
  lastSlip: string | null;
  todayCheckin: GoalCheckin | null;
  best: number;
};

export function goalStats(goal: Goal, checkins: GoalCheckin[], today: string): GoalStats {
  const mine = checkins.filter((c) => c.goal_id === goal.id && c.day >= goal.started_on && c.day <= today);
  const todayCheckin = mine.find((c) => c.day === today) ?? null;
  const keptToday = todayCheckin?.kept === true;
  const slips = mine.filter((c) => !c.kept).map((c) => c.day).sort();
  const lastSlip = slips.length ? slips[slips.length - 1] : null;

  const streakStart = lastSlip ? addDays(lastSlip, 1) : goal.started_on;
  const dayCount = Math.max(0, daysBetween(streakStart, today) + (keptToday ? 1 : 0));

  const elapsed = Math.max(0, daysBetween(goal.started_on, today)) + (keptToday ? 1 : 0);
  const slipsCounted = slips.filter((d) => d < today).length;
  const daysKept = Math.max(0, elapsed - slipsCounted);

  // Best run between slips.
  let best = 0;
  let runStart = goal.started_on;
  for (const s of slips) {
    best = Math.max(best, daysBetween(runStart, s));
    runStart = addDays(s, 1);
  }
  best = Math.max(best, dayCount);

  const perDay = goal.money_per_day == null ? null : Number(goal.money_per_day);
  return {
    dayCount,
    daysKept,
    savedSoFar: perDay && perDay > 0 ? Math.round(daysKept * perDay) : null,
    lastSlip,
    todayCheckin,
    best,
  };
}

export const HELP_LINES = [
  { label: "Gambling help: 1-800-GAMBLER", tel: "tel:18004262537" },
  { label: "SAMHSA: 1-800-662-4357", tel: "tel:18006624357" },
];

export const DEFAULT_SWAPS = ["Walk Hank", "Range or golf", "Minecraft city build", "Call someone"];
