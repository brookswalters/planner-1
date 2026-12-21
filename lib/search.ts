// Search everything: which tables and columns are searched, how a hit is labeled, and where it opens.
// Runs in the browser as the signed-in person, so row-level security limits it to what they can
// already see in the app. Nothing is sent anywhere else (no Claude).

export type Row = Record<string, unknown>;
export type Source = {
  id: string;
  table: string;
  /** Text columns matched with a case-insensitive "contains". */
  cols: string[];
  /** Extra columns read for the label and link. */
  extra?: string[];
  group: string;
  emoji: string;
  title: (r: Row) => string;
  sub?: (r: Row, today: string) => string;
  href: (r: Row, today: string) => string;
  order?: string;
};

const s = (v: unknown) => (v == null ? "" : String(v));

/** Where a task opens: today's on Today, parked ones on Week, others on the Calendar. */
export function taskHref(r: Row, today: string): string {
  const d = s(r.plan_date);
  if (!d || d === "null") return "/week";
  if (d === today) return "/today";
  return "/calendar";
}

export const SOURCES: Source[] = [
  { id: "tasks", table: "tasks", cols: ["title", "notes"], extra: ["plan_date", "status"], group: "Tasks", emoji: "✅", title: (r) => s(r.title), sub: (r) => [s(r.plan_date) || "Someday", r.status === "done" ? "done" : ""].filter(Boolean).join(" · "), href: taskHref, order: "plan_date" },
  { id: "lists", table: "list_items", cols: ["text"], group: "Lists", emoji: "📝", title: (r) => s(r.text), href: () => "/lists" },
  { id: "list-sections", table: "list_sections", cols: ["title"], group: "Lists", emoji: "🗂️", title: (r) => s(r.title), href: () => "/lists" },
  { id: "people", table: "people", cols: ["name", "nickname", "relationship", "notes"], group: "People", emoji: "👤", title: (r) => s(r.name), sub: (r) => s(r.relationship), href: () => "/people" },
  { id: "person-notes", table: "person_notes", cols: ["title", "details", "occasion"], group: "People", emoji: "🎁", title: (r) => s(r.title), sub: (r) => s(r.occasion), href: () => "/people" },
  { id: "journal", table: "journal", cols: ["line", "entry"], extra: ["day"], group: "Journal", emoji: "📔", title: (r) => s(r.line) || s(r.entry).slice(0, 80), sub: (r) => s(r.day), href: () => "/journal", order: "day" },
  { id: "memories", table: "memories", cols: ["title", "notes", "place"], extra: ["happened_on"], group: "Memories", emoji: "📸", title: (r) => s(r.title), sub: (r) => [s(r.happened_on), s(r.place)].filter(Boolean).join(" · "), href: () => "/memories" },
  { id: "media", table: "media", cols: ["title", "creator", "review", "recommended_by"], extra: ["kind"], group: "Watch & read", emoji: "🎬", title: (r) => s(r.title), sub: (r) => s(r.creator), href: () => "/media" },
  { id: "trips", table: "trips", cols: ["destination", "notes"], group: "Trips", emoji: "✈️", title: (r) => s(r.destination), href: () => "/trips" },
  { id: "trip-items", table: "trip_items", cols: ["title"], group: "Trips", emoji: "🧳", title: (r) => s(r.title), href: () => "/trips" },
  { id: "recipes", table: "recipes", cols: ["title", "notes", "steps"], group: "Meals", emoji: "🍲", title: (r) => s(r.title), href: () => "/meals" },
  { id: "groceries", table: "grocery_items", cols: ["name"], group: "Meals", emoji: "🛒", title: (r) => s(r.name), sub: () => "Groceries", href: () => "/meals" },
  { id: "fridge", table: "pantry_items", cols: ["name"], group: "Meals", emoji: "🧊", title: (r) => s(r.name), sub: () => "Fridge", href: () => "/meals" },
  { id: "goals", table: "goals", cols: ["name", "why"], group: "Goals", emoji: "🎯", title: (r) => s(r.name), href: () => "/goals" },
  { id: "home", table: "upkeep_items", cols: ["name", "room", "notes"], group: "Home", emoji: "🧹", title: (r) => s(r.name), sub: (r) => s(r.room), href: () => "/home" },
  { id: "house", table: "house_listings", cols: ["address", "notes", "pros", "cons"], group: "House hunting", emoji: "🏡", title: (r) => s(r.address), href: () => "/house" },
  { id: "house-steps", table: "house_steps", cols: ["title", "note"], group: "House hunting", emoji: "📋", title: (r) => s(r.title), href: () => "/house" },
  { id: "pets", table: "pets", cols: ["name", "species"], group: "Pets", emoji: "🐾", title: (r) => s(r.name), sub: (r) => s(r.species), href: (r) => `/pets?pet=${s(r.id)}` },
  { id: "pet-visits", table: "pet_vet_visits", cols: ["reason", "notes"], extra: ["pet_id", "visit_on"], group: "Pets", emoji: "🩺", title: (r) => s(r.reason), sub: (r) => s(r.visit_on), href: (r) => `/pets?pet=${s(r.pet_id)}` },
  { id: "health-providers", table: "health_providers", cols: ["name", "notes", "address"], group: "Health", emoji: "🩺", title: (r) => s(r.name), href: () => "/health" },
  { id: "health-visits", table: "health_visits", cols: ["reason", "notes"], extra: ["visit_on"], group: "Health", emoji: "📅", title: (r) => s(r.reason), sub: (r) => s(r.visit_on), href: () => "/health" },
  { id: "health-meds", table: "health_meds", cols: ["name", "notes"], group: "Health", emoji: "💊", title: (r) => s(r.name), href: () => "/health" },
  { id: "health-logs", table: "health_logs", cols: ["text"], extra: ["day"], group: "Health", emoji: "📈", title: (r) => s(r.text), sub: (r) => s(r.day), href: () => "/health" },
  { id: "gym", table: "gym_workouts", cols: ["title", "notes", "place"], extra: ["day"], group: "Gym", emoji: "🏋️", title: (r) => s(r.title), sub: (r) => s(r.day), href: () => "/gym", order: "day" },
  { id: "gym-exercises", table: "gym_exercises", cols: ["name"], group: "Gym", emoji: "💪", title: (r) => s(r.name), href: () => "/gym" },
  { id: "cars", table: "cars", cols: ["name", "make", "model", "notes"], group: "Car", emoji: "🚗", title: (r) => s(r.name), href: () => "/car" },
  { id: "car-items", table: "car_items", cols: ["name"], group: "Car", emoji: "🔧", title: (r) => s(r.name), href: () => "/car" },
  { id: "home-items", table: "home_items", cols: ["name", "brand", "serial", "notes", "room"], extra: ["room"], group: "Home inventory", emoji: "📦", title: (r) => s(r.name), sub: (r) => s(r.room), href: () => "/inventory" },
  { id: "documents", table: "documents", cols: ["title", "notes"], extra: ["expires_on"], group: "Documents", emoji: "🗂️", title: (r) => s(r.title), sub: (r) => (r.expires_on ? `Expires ${s(r.expires_on)}` : ""), href: () => "/documents" },
  { id: "habits", table: "habits", cols: ["name"], group: "Habits", emoji: "✅", title: (r) => s(r.name), href: () => "/habits" },
  { id: "routine-steps", table: "routine_steps", cols: ["text"], group: "Habits", emoji: "🌅", title: (r) => s(r.text), sub: () => "Routine step", href: () => "/habits" },
  { id: "car-logs", table: "car_logs", cols: ["title", "notes"], extra: ["day"], group: "Car", emoji: "🧾", title: (r) => s(r.title), sub: (r) => s(r.day), href: () => "/car", order: "day" },
  { id: "bills", table: "money_recurring", cols: ["name", "category"], group: "Money", emoji: "💵", title: (r) => s(r.name), sub: (r) => s(r.category), href: () => "/money" },
  { id: "money-entries", table: "money_entries", cols: ["name", "note"], extra: ["on_date"], group: "Money", emoji: "💸", title: (r) => s(r.name), sub: (r) => s(r.on_date), href: () => "/money", order: "on_date" },
  { id: "work-wins", table: "work_wins", cols: ["text"], group: "Work", emoji: "🏆", title: (r) => s(r.text), href: () => "/work" },
  { id: "oncall", table: "oncall_incidents", cols: ["symptom", "root_cause", "fix", "system"], group: "Work", emoji: "🚨", title: (r) => s(r.symptom), sub: (r) => s(r.system), href: () => "/work" },
  { id: "skills", table: "skills", cols: ["name", "why"], group: "Work", emoji: "📚", title: (r) => s(r.name), href: () => "/work" },
  { id: "games", table: "video_games", cols: ["title", "notes", "platform"], group: "Play", emoji: "🎮", title: (r) => s(r.title), sub: (r) => s(r.platform), href: () => "/play" },
  { id: "reviews", table: "weekly_reviews", cols: ["summary", "try_next"], extra: ["week_start"], group: "Weekly review", emoji: "🗓️", title: (r) => s(r.summary).slice(0, 80) || "Weekly review", sub: (r) => s(r.week_start), href: () => "/review" },
];

/** What goes into the filter: letters, numbers and plain punctuation only (no PostgREST syntax). */
export function cleanQuery(q: string): string {
  return q
    .replace(/[%_*,()"\\.:]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

/** PostgREST "or" filter: any of the columns contains the query. */
export const orFilter = (cols: string[], q: string) => cols.map((c) => `${c}.ilike."%${q}%"`).join(",");

/** The bit of text around the match, for a result's second line. */
export function snippet(text: string, q: string, width = 70): string {
  const t = text.replace(/\s+/g, " ").trim();
  const i = t.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return t.length > width ? t.slice(0, width - 1) + "…" : t;
  const start = Math.max(0, i - Math.floor((width - q.length) / 2));
  const end = Math.min(t.length, start + width);
  return (start > 0 ? "…" : "") + t.slice(start, end) + (end < t.length ? "…" : "");
}

/** The first searched column that matched, when it isn't the title itself. */
export function matchedText(src: Source, r: Row, q: string): string | null {
  const title = src.title(r).toLowerCase();
  const ql = q.toLowerCase();
  if (title.includes(ql)) return null;
  for (const c of src.cols) {
    const v = s(r[c]);
    if (v.toLowerCase().includes(ql)) return snippet(v, q);
  }
  return null;
}
