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
  "pets", "pet_care_items", "pet_care_checks", "pet_weights", "pet_vet_visits", "pet_meds", "pet_barks", "pet_bark_plans", "pet_stuff",
  "health_providers", "health_visits", "health_meds", "health_logs", "health_info", "health_daily",
  "gym_settings", "gym_exercises", "gym_routines", "gym_workouts", "gym_sets",
  "cars", "car_items", "car_logs", "documents",
  "work_settings", "work_wins", "oncall_incidents", "ba_projects", "ba_items", "skills", "skill_steps", "resume_bullets",
  "daily_games", "daily_results", "video_games", "game_sessions", "realm_builds", "pencil_pages",
  "meeting_action_items", "money_merchants",
  "sports_settings", "fantasy_leagues", "fantasy_weeks", "sports_picks", "sports_contests", "golf_cards", "fantasy_payouts", "sports_balances", "sports_books", "sports_moves", "sports_promos",
] as const;

export type BackupTable = (typeof BACKUP_TABLES)[number];

/** Tables each one points at (foreign keys inside the backup). A restore adds these first. */
export const RESTORE_DEPS: Partial<Record<BackupTable, BackupTable[]>> = {
  ba_items: ["ba_projects"], car_items: ["cars"], car_logs: ["car_items", "cars"], daily_results: ["daily_games"],
  focus_sessions: ["tasks"], game_sessions: ["memories", "video_games"], goal_checkins: ["goals"], grocery_items: ["recipes"],
  gym_sets: ["gym_exercises", "gym_workouts"], gym_workouts: ["gym_routines"], habit_checks: ["habits"],
  health_visits: ["health_providers", "tasks"], house_listings: ["tasks"], house_prices: ["house_listings"], house_settings: ["money_goals"],
  list_items: ["list_sections", "tasks"], meal_plan: ["recipes"], meeting_action_items: ["tasks"], meeting_tags: ["ba_projects"],
  money_entries: ["accounts", "money_recurring"], money_recurring: ["accounts"], one_on_one_topics: ["ba_projects"], person_notes: ["people"],
  pet_care_checks: ["pet_care_items"], pet_care_items: ["pets"], pet_meds: ["pets"], pet_vet_visits: ["pets", "tasks", "transactions"],
  pet_weights: ["pets"], pet_barks: ["pets"], pet_bark_plans: ["pets"], pet_stuff: ["pets"], fantasy_weeks: ["fantasy_leagues"], fantasy_payouts: ["fantasy_leagues"], realm_builds: ["memories"], routine_checks: ["routine_steps"], routine_steps: ["routines"], skill_steps: ["skills"],
  tasks: [
    "ba_items", "ba_projects", "car_items", "cars", "gym_routines", "health_meds", "health_providers", "house_steps", "meal_plan",
    "money_entries", "pencil_pages", "pet_meds", "skill_steps", "skills", "trip_items", "upkeep_items",
  ],
  trip_items: ["trips"], trips: ["memories"],
};

/** Columns pointing at rows of the same table: those rows go in parents-first. */
export const SELF_REFS: Partial<Record<BackupTable, string[]>> = { tasks: ["parent_id", "after_id", "wait_ids"] };

/** Columns the database fills in itself. */
export const GENERATED: Partial<Record<BackupTable, string[]>> = { oncall_incidents: ["search"], memories: ["month_day"], journal: ["month_day"] };

/** Shared with your person, so they're kept on their side too; a restore leaves them alone. */
export const RESTORE_SKIP: BackupTable[] = ["us_items", "us_dates", "golf_cards"];

/** Backup tables in an order where every table comes after the ones it points at. */
export function restoreOrder(): BackupTable[] {
  const out: BackupTable[] = [];
  const seen = new Set<BackupTable>();
  const visit = (t: BackupTable) => {
    if (seen.has(t)) return;
    seen.add(t);
    for (const d of RESTORE_DEPS[t] ?? []) visit(d);
    out.push(t);
  };
  for (const t of BACKUP_TABLES) visit(t);
  return out.filter((t) => !RESTORE_SKIP.includes(t));
}

type Row = Record<string, unknown>;

/** Rows that point at others in the same table go after them (steps after their task, waits after what they wait on). */
export function selfOrder(rows: Row[], cols: string[]): Row[] {
  const byId = new Map(rows.map((r) => [String(r.id), r]));
  const out: Row[] = [];
  const state = new Map<string, 1 | 2>();
  const visit = (r: Row) => {
    const id = String(r.id);
    if (state.get(id)) return; // done, or a loop (the database will refuse it)
    state.set(id, 1);
    for (const c of cols) {
      const v = r[c];
      for (const ref of Array.isArray(v) ? v : v == null ? [] : [v]) {
        const p = byId.get(String(ref));
        if (p) visit(p);
      }
    }
    state.set(id, 2);
    out.push(r);
  };
  rows.forEach(visit);
  return out;
}

export type Backup = { exportedAt: string | null; userId: string | null; tables: Partial<Record<BackupTable, Row[]>> };

/** Read a backup's data.json. Unknown tables are dropped. Throws a plain message when it isn't a Life Hub backup. */
export function parseBackup(text: string): Backup {
  let j: unknown;
  try {
    j = JSON.parse(text);
  } catch {
    throw new Error("That file isn't a Life Hub backup.");
  }
  const o = j as { app?: unknown; exported_at?: unknown; user_id?: unknown; tables?: unknown };
  if (!o || o.app !== "Life Hub" || !o.tables || typeof o.tables !== "object") throw new Error("That file isn't a Life Hub backup.");
  const tables: Backup["tables"] = {};
  for (const t of BACKUP_TABLES) {
    const rows = (o.tables as Record<string, unknown>)[t];
    if (Array.isArray(rows)) tables[t] = rows.filter((r): r is Row => !!r && typeof r === "object" && !Array.isArray(r));
  }
  return { exportedAt: typeof o.exported_at === "string" ? o.exported_at : null, userId: typeof o.user_id === "string" ? o.user_id : null, tables };
}

/** Rows ready to add back to this account: yours only (moved to this account if you signed up again), parents first, no generated columns. */
export function rowsToRestore(b: Backup, table: BackupTable, userId: string): Row[] {
  const gen = GENERATED[table] ?? [];
  const rows = (b.tables[table] ?? [])
    .filter((r) => !("user_id" in r) || r.user_id === userId || (b.userId != null && r.user_id === b.userId))
    .map((r) => {
      const c: Row = { ...r };
      if ("user_id" in c) c.user_id = userId;
      for (const g of gen) delete c[g];
      return c;
    });
  const self = SELF_REFS[table];
  return self ? selfOrder(rows, self) : rows;
}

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
