import { describe, expect, it } from "vitest";
import type { Memory } from "@/lib/memories";
import { reviewYear, yearReview, type YearSrc } from "@/lib/year-review";

const empty: YearSrc = {
  tasksDone: [], plans: [], topDone: 0, habits: [], checks: [], workouts: [], focus: [], memories: [], trips: [], media: [],
  games: [], journalDays: 0, wins: 0, txns: [], checkins: [], sleep: [], memoryRows: [], meals: [], recipesAdded: 0, steps: [],
};
const mem = (p: Partial<Memory>): Memory => ({
  id: Math.random().toString(36), user_id: "u", happened_on: "2026-06-01", kind: "other", title: "x", place: null, people: [], notes: null, rating: null, details: {}, photo_paths: [], created_at: "", ...p,
});

describe("year in review", () => {
  it("opens on last year in January, this year otherwise", () => {
    expect(reviewYear("2027-01-04")).toBe(2026);
    expect(reviewYear("2026-12-21")).toBe(2026);
  });

  it("counts by month and finds the best month", () => {
    const r = yearReview(
      {
        ...empty,
        // 18:00 UTC is midday in Chicago, so each lands on its own date.
        tasksDone: ["2026-03-02", "2026-03-09", "2026-07-01"].map((d) => ({ area: "home", completed_at: `${d}T18:00:00Z` })),
        workouts: [{ day: "2026-05-01", minutes: 30 }, { day: "2026-05-01", minutes: 20 }, { day: "2026-05-03", minutes: 40 }, { day: "2026-09-10", minutes: 30 }],
      },
      2026,
      "2026-12-21",
    );
    expect(r.tasksByMonth[2]).toBe(2);
    expect(r.tasksByMonth[6]).toBe(1);
    expect(r.bestTaskMonth).toBe(2);
    expect(r.gymByMonth[4]).toBe(2); // two days, not three workouts
    expect(r.bestGymMonth).toBe(4);
    expect(r.gym.minutes).toBe(120);
  });

  it("adds memories, golf, trips, media and meals", () => {
    const r = yearReview(
      {
        ...empty,
        memoryRows: [
          mem({ kind: "golf_round", details: { score: 92 } }),
          mem({ kind: "golf_round", details: { score: 88 }, place: "Pine Course" }),
          mem({ kind: "concert", people: ["Sam"], happened_on: "2025-05-01" }),
        ],
        trips: [{ destination: "Lake", start_on: "2026-07-01", end_on: "2026-07-04" }, { destination: "NYE", start_on: "2026-12-30", end_on: "2027-01-02" }],
        media: [
          { title: "A", kind: "movie", watched_on: "2026-02-01", status: "done" },
          { title: "B", kind: "book", watched_on: "2026-02-03", status: "done" },
          { title: "C", kind: "movie", watched_on: "2026-02-05", status: "watching" },
        ],
        meals: [
          { day: "2026-01-02", recipe: "Tacos" },
          { day: "2026-01-09", recipe: "Tacos" },
          { day: "2026-01-10", recipe: "Chili" },
        ],
        recipesAdded: 4,
      },
      2026,
      "2026-12-31",
    );
    expect(r.memoryYear.total).toBe(2);
    expect(r.memoryYear.rounds).toBe(2);
    expect(r.memoryYear.bestGolf).toBe(88);
    expect(r.tripDays).toBe(4 + 2); // only the days inside the year
    expect([r.movies, r.books]).toEqual([1, 1]);
    expect(r.meals).toEqual({ fromRecipes: 3, favorites: [["Tacos", 2], ["Chili", 1]], recipesAdded: 4 });
    expect(r.empty).toBe(false);
  });

  it("averages steps and says when a year is empty", () => {
    const r = yearReview({ ...empty, steps: [{ steps: 8000 }, { steps: 10000 }, { steps: null }] }, 2024, "2026-12-21");
    expect(r.stepsAvg).toBe(9000);
    expect(r.empty).toBe(true);
  });
});
