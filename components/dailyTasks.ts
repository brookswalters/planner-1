import type { SupabaseClient } from "@supabase/supabase-js";

// Things that come due each day and turn into tasks (bills, birthdays, pet doses, upkeep, ...),
// in the order the server runs them. The key is this device's "already did today" marker.
const STEPS: [rpc: string, key: string][] = [
  ["rollover_tasks", "rolled"],
  ["pet_due_tasks", "pet-due"],
  ["people_date_tasks", "people-due"],
  ["money_tasks", "money-due"],
  ["upkeep_tasks", "home-due"],
  ["meal_tasks", "meals-due"],
  ["learning_tasks", "learn-due"],
  ["trip_tasks", "trips-due"],
  ["health_due_tasks", "health-due"],
  ["car_due_tasks", "car-due"],
  ["event_series_fill", "series-due"],
  ["gym_tasks", "gym-due"],
  ["house_tasks", "house-due"],
];

let running: Promise<void> | null = null;

/**
 * Once a day: make the day's automatic tasks. Only one run at a time — an app reload, a second tab
 * or another device opening at the same moment used to run these twice and double the tasks.
 */
export function runDailyTasks(supabase: SupabaseClient, uid: string, today: string): Promise<void> {
  const doneKey = `lifehub:daily:${uid}`;
  if (localStorage.getItem(doneKey) === today) return Promise.resolve();
  if (running) return running;
  const work = async () => {
    if (localStorage.getItem(doneKey) === today) return; // another tab finished while we waited
    // One server call that runs every step under a lock (from the "no double tasks" SQL).
    const { error } = await supabase.rpc("daily_tasks", { p_today: today });
    if (!error) {
      localStorage.setItem(doneKey, today);
      return;
    }
    // Before that SQL runs: step by step, each no-op until its feature's SQL has run.
    for (const [rpc, key] of STEPS) {
      const k = `lifehub:${key}:${uid}`;
      if (localStorage.getItem(k) === today) continue;
      const { error: e } = await supabase.rpc(rpc, { p_today: today });
      if (!e) localStorage.setItem(k, today);
    }
  };
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  const run: Promise<void> = (locks ? locks.request(`lifehub-daily:${uid}`, work).then(() => undefined) : work()).finally(() => {
    running = null;
  });
  running = run;
  return run;
}
