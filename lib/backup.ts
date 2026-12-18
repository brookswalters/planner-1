// "Download everything": which tables go in the backup, and CSV for each (pure).

/** Your own data, table by table. Left out: secrets (sign-in links, tokens, calendar links) and copies the app rebuilds. */
export const BACKUP_TABLES = [
  "profiles", "tasks", "day_plans", "week_plans", "weekly_reviews", "goals", "goal_checkins",
  "list_sections", "list_items", "captures",
  "habits", "habit_checks", "routines", "routine_steps", "routine_checks", "checkins", "focus_sessions",
  "event_series", "meeting_tags", "meeting_notes", "one_on_one_topics", "trips", "trip_items", "packing_template",
  "people", "person_notes", "us_items", "us_dates", "memories", "journal", "media", "media_settings",
  "money_settings", "accounts", "money_recurring", "money_entries", "transactions", "budgets", "money_goals",
  "home_settings", "upkeep_items", "house_settings", "house_steps", "house_listings", "house_prices",
  "meal_settings", "recipes", "meal_plan", "grocery_items", "grocery_aisles", "grocery_staples", "pantry_items",
  "pets", "pet_care_items", "pet_care_checks", "pet_weights", "pet_vet_visits", "pet_meds",
  "health_providers", "health_visits", "health_meds", "health_logs", "health_info", "health_daily",
  "gym_settings", "gym_exercises", "gym_routines", "gym_workouts", "gym_sets",
  "cars", "car_items", "car_logs", "documents",
  "work_settings", "work_wins", "oncall_incidents", "ba_projects", "ba_items", "skills", "skill_steps", "resume_bullets",
  "daily_games", "daily_results", "video_games", "game_sessions", "realm_builds", "pencil_pages",
] as const;

export const BACKUP_EVERY_DAYS = 30;

const cell = (v: unknown) => {
  if (v == null) return "";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(s) || /^[=+\-@\t]/.test(s) ? `"${(/^[=+\-@\t]/.test(s) ? "'" : "") + s.replace(/"/g, '""')}"` : s;
};

/** Rows as CSV: every column any row has, header first. Cells that start like a formula are defused. */
export function toCsv(rows: Record<string, unknown>[]) {
  if (!rows.length) return "";
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\n") + "\n";
}

/** Should Today suggest a backup? Not until a month after the last one (or after a "later"). */
export function backupDue(lastAt: number | null, snoozedUntil: number | null, now: number, firstSeen: number) {
  if (snoozedUntil && now < snoozedUntil) return false;
  const since = lastAt ?? firstSeen;
  return now - since >= BACKUP_EVERY_DAYS * 864e5;
}
