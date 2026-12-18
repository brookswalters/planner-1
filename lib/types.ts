export const AREAS = ["work", "personal", "dog_care", "money", "cards", "home", "meals", "health"] as const;
export type Area = (typeof AREAS)[number];
export type TaskStatus = "todo" | "doing" | "done" | "dropped";

export type Task = {
  id: string;
  user_id: string;
  title: string;
  notes: string | null;
  area: Area;
  status: TaskStatus;
  priority: number | null;
  plan_date: string | null;
  start_at: string | null;
  duration_min: number | null;
  due_at: string | null;
  rollover_count: number;
  source: string | null;
  notion_page_id: string | null;
  project_id?: string | null; // a Work project (ba_projects)
  parent_id?: string | null; // a step of this task (Notion's Parent Task)
  after_id?: string | null; // old single "waits on" link, copied into wait_ids
  wait_ids?: string[]; // waits on these tasks until all are done (Life Hub only)
  pencil_page_id?: string | null; // handwritten on the Pencil page
  money_entry_id?: string | null;
  card_ref?: string | null; // "Ship ..." task for a Card Vault sale ("sale:<id>") or lot ("lot:<id>") // a "Pay ..." task for a Money forecast entry
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type DayPlan = {
  id: string;
  user_id: string;
  plan_date: string;
  top3: string[];
  morning_note: string | null;
  shutdown_done: boolean;
  shutdown_note: string | null;
};

export type Goal = {
  id: string;
  user_id: string;
  name: string;
  kind: "quit" | "build" | string;
  started_on: string;
  why: string | null;
  swaps: string[];
  money_per_day: number | null;
  /** Money category whose spending this goal watches (e.g. "Sports Betting"), shown on the Goals tile. */
  money_category?: string | null;
  archived: boolean;
};

export type GoalCheckin = {
  goal_id: string;
  user_id: string;
  day: string;
  kept: boolean;
  note: string | null;
};

export type CalEvent = {
  id: string;
  calendar: string | null;
  title: string | null;
  start_at: string | null;
  end_at: string | null;
  all_day: boolean;
};

/** A task as Claude proposes it, before it is saved. */
export type DraftTask = {
  title: string;
  area: Area;
  priority: 1 | 2 | 3;
  duration_min: number | null;
  plan_date: string;
  start_at: string | null;
  due_at: string | null;
  notes: string | null;
  /** Work project name, picked in the review tray; saved as project_id (created if new). */
  project?: string | null;
  /** Links inside one review tray: ref names this draft; parent_ref / after_ref point at another's ref. */
  ref?: string;
  parent_ref?: string | null;
  after_ref?: string | null;
  /** A task you already have that this new one is a step of (picked in the tray). */
  parent_id?: string | null;
  /** Its title, to show on the chip. */
  parent_title?: string | null;
};

export type Profile = {
  user_id: string;
  display_name: string | null;
  home: "today" | "lists" | string;
  parse_hints: string | null;
  digest_time: string | null; // "HH:MM:SS"
  reminders_on: boolean;
  quiet_start: string | null; // "HH:MM:SS"
  quiet_end: string | null;
  daily_cap: number; // 1–4
  weekly_day: number | null; // 0 = Mon … 6 = Sun
  weekly_time: string | null;
  task_remind_min?: number | null; // heads-up before timed tasks; null = off
  meeting_remind_min?: number | null; // heads-up before meetings; null = off
  meeting_remind_scope?: "work" | "all";
  shutdown_time?: string | null; // workday shutdown nudge
  weather_lat?: number | null;
  weather_lon?: number | null;
  weather_place?: string | null;
};

export type ListSection = {
  id: string;
  user_id: string;
  title: string;
  color: string;
  sort: number;
  created_at: string;
};

export type ListItem = {
  id: string;
  user_id: string;
  section_id: string;
  text: string;
  done: boolean;
  done_at: string | null;
  sort: number;
  remind_at: string | null;
  notified_at: string | null;
  created_at: string;
  repeat_days?: number | null; // comes back this many days after it's checked off
  task_id?: string | null; // linked planner task, if sent to Today/Week
  task?: { plan_date: string | null; start_at: string | null; status: TaskStatus } | null;
};
