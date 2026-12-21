// Year in review (pure): a whole year from rows the page loads. Worked out on the device; never sent to Claude.
import { yearInReview, type Memory } from "@/lib/memories";
import { recapRange, type RecapSrc } from "@/lib/recap";
import { ctDateOf } from "@/lib/time";

export type YearSrc = RecapSrc & {
  /** Full memories for the year (places, people, golf scores, games). */
  memoryRows: Memory[];
  /** Planned meals with a recipe, and the recipe's title. */
  meals: { day: string; recipe: string | null }[];
  recipesAdded: number;
  steps: { steps: number | null }[];
};

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The year the page opens on: this year, except in January, when last year just ended. */
export const reviewYear = (today: string) => (today.slice(5, 7) === "01" ? +today.slice(0, 4) - 1 : +today.slice(0, 4));

const perMonth = (days: string[]) => {
  const out = Array(12).fill(0) as number[];
  for (const d of days) out[+d.slice(5, 7) - 1]++;
  return out;
};
/** The busiest month (index), or null when the year is empty. Ties go to the earlier month. */
const best = (xs: number[]) => (xs.some((x) => x > 0) ? xs.indexOf(Math.max(...xs)) : null);

export function yearReview(src: YearSrc, year: number, today: string) {
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  const base = recapRange(src, from, to, today);

  const tasksByMonth = perMonth(src.tasksDone.map((t) => ctDateOf(t.completed_at)));
  const gymByMonth = perMonth([...new Set(src.workouts.map((w) => w.day))]);

  // Meals: how many dinners came from your recipes, and the ones you made most.
  const made = new Map<string, number>();
  for (const m of src.meals) if (m.recipe) made.set(m.recipe, (made.get(m.recipe) ?? 0) + 1);
  const favorites = [...made.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3);

  // Movies and books you finished, and the ones you rated highest.
  const done = base.media;
  const movies = done.filter((m) => m.kind !== "book");
  const books = done.filter((m) => m.kind === "book");

  // Habits: the longest run you put together all year.
  const topHabit = [...base.habits].sort((a, b) => b.best - a.best)[0] ?? null;

  const tripDays = src.trips.reduce((n, t) => {
    if (!t.start_on || !t.end_on) return n;
    const a = t.start_on < from ? from : t.start_on;
    const b = t.end_on > to ? to : t.end_on;
    return n + Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1);
  }, 0);

  const steps = src.steps.map((s) => s.steps).filter((x): x is number => !!x);

  return {
    ...base,
    year,
    tasksByMonth,
    gymByMonth,
    bestTaskMonth: best(tasksByMonth),
    bestGymMonth: best(gymByMonth),
    memoryYear: yearInReview(src.memoryRows, year),
    meals: { fromRecipes: src.meals.filter((m) => m.recipe).length, favorites, recipesAdded: src.recipesAdded },
    movies: movies.length,
    books: books.length,
    topHabit,
    tripDays,
    stepsAvg: steps.length ? Math.round(steps.reduce((a, b) => a + b, 0) / steps.length) : null,
    empty: base.tasks.done === 0 && base.gym.days === 0 && src.memoryRows.length === 0 && done.length === 0 && src.meals.length === 0,
  };
}
export type YearReview = ReturnType<typeof yearReview>;
