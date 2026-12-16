// Apple Fitness → Gym: turns what the iPhone sends into workouts. Pure; the route does the saving.
// Accepts Health Auto Export's REST format ({data:{workouts:[…]}}), a plain list, or one workout
// from a Shortcut ({type, start, minutes, miles, calories}). Nothing here goes anywhere else.
import { ctDateOf } from "./time";
import type { WorkoutKind } from "./gym";

export type AppleWorkout = {
  ext_id: string;
  kind: WorkoutKind;
  title: string;
  day: string;
  start_at: string | null;
  minutes: number | null;
  distance_mi: number | null;
  calories: number | null;
  avg_hr: number | null;
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const pick = (o: Obj, ...keys: string[]) => {
  for (const k of keys) if (o[k] != null && o[k] !== "") return o[k];
  return undefined;
};

/** A number from 12, "12.5", "12,5" or {qty: 12, units: "mi"}; with the units if given. */
function qty(v: unknown): { n: number; units: string } | null {
  if (v == null || v === "") return null;
  if (isObj(v)) {
    const q = qty(pick(v, "qty", "quantity", "value", "avg", "Avg"));
    return q ? { n: q.n, units: String(pick(v, "units", "unit") ?? q.units).toLowerCase() } : null;
  }
  const m = String(v).replace(",", ".").match(/-?\d+(\.\d+)?/);
  if (!m) return null;
  const units = String(v).replace(m[0], "").trim().toLowerCase();
  const n = Number(m[0]);
  return Number.isFinite(n) ? { n, units } : null;
}

/** "2026-12-15 07:02:11 -0600" (Health Auto Export), ISO, or anything Date can read. */
export function parseWhen(v: unknown): Date | null {
  if (v == null || v === "") return null;
  const s = String(v).trim();
  const hae = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)\s*([+-])(\d{2}):?(\d{2})$/);
  const d = hae ? new Date(`${hae[1]}T${hae[2].length === 5 ? hae[2] + ":00" : hae[2]}${hae[3]}${hae[4]}:${hae[5]}`) : new Date(s.replace(" at ", " "));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Apple's activity name → our kind. Strength-type work counts as a lift. */
export function kindFromApple(name: string): WorkoutKind {
  const n = name.toLowerCase();
  if (/run|jog/.test(n)) return "run";
  if (/walk|hik/.test(n)) return "walk";
  if (/cycl|bike|biking|spin/.test(n)) return "bike";
  if (/swim/.test(n)) return "swim";
  if (/strength|weight|functional|core|cross ?training|hiit|high intensity|kettlebell/.test(n)) return "lift";
  if (/yoga|pilates|barre|dance|mind|cooldown|cool down|stretch|flexib|tai chi|kickbox|boxing|martial|step|aerobic|cardio class/.test(n)) return "class";
  if (/ball|tennis|golf|soccer|hockey|pickle|badminton|volley|squash|racquet|climb|ski|snowboard|skat|rowing|paddl|surf|sport|lacrosse|rugby|baseball|softball|cricket|bowling/.test(n)) return "sport";
  return "other";
}

function miles(v: unknown): number | null {
  const q = qty(v);
  if (!q || q.n <= 0) return null;
  const u = q.units;
  const mi = /^km|kilom/.test(u) ? q.n * 0.621371 : /^m$|^meter|^metre/.test(u) ? q.n / 1609.344 : /yd|yard/.test(u) ? q.n / 1760 : q.n;
  return Math.round(mi * 100) / 100;
}

function kcal(v: unknown): number | null {
  const q = qty(v);
  if (!q || q.n <= 0) return null;
  return Math.round(/kj|kilojoule/.test(q.units) ? q.n / 4.184 : q.n);
}

/** Minutes from start/end, else from a duration (Health Auto Export sends seconds; a Shortcut, minutes). */
function minutesOf(o: Obj, start: Date | null): number | null {
  const end = parseWhen(pick(o, "end", "endDate", "End Date", "end_date"));
  if (start && end && end > start) return Math.max(1, Math.round((end.getTime() - start.getTime()) / 60000));
  const m = qty(pick(o, "minutes", "Minutes"));
  if (m) return m.n > 0 ? Math.round(m.n) : null;
  const d = qty(pick(o, "duration", "Duration"));
  if (!d || d.n <= 0) return null;
  if (/^h/.test(d.units)) return Math.round(d.n * 60);
  if (/^min/.test(d.units)) return Math.round(d.n);
  if (/^s/.test(d.units)) return Math.max(1, Math.round(d.n / 60));
  return d.n > 300 ? Math.max(1, Math.round(d.n / 60)) : Math.round(d.n); // no units: big numbers are seconds
}

/** Whether a payload carries sleep/steps/heart metrics (apple-health.ts), so it isn't taken for one workout. */
export function hasHealthMetrics(body: unknown): boolean {
  const keys = (o: Obj) => "steps" in o || "sleep_hours" in o || "sleep_minutes" in o || "resting_hr" in o;
  if (Array.isArray(body)) return body.some((b) => isObj(b) && keys(b));
  if (!isObj(body)) return false;
  const data = isObj(body.data) ? body.data : body;
  return Array.isArray(data.metrics) || keys(body);
}

/** All the workouts in a payload, cleaned up. Bad entries are skipped, not fatal. */
export function parseAppleWorkouts(body: unknown, now: Date = new Date()): AppleWorkout[] {
  let list: unknown[] = [];
  if (Array.isArray(body) && !hasHealthMetrics(body)) list = body;
  else if (isObj(body)) {
    const data = isObj(body.data) ? body.data : body;
    if (Array.isArray(data.workouts)) list = data.workouts;
    else if (Array.isArray(body.workouts)) list = body.workouts;
    else if (!hasHealthMetrics(body)) list = [body]; // sleep & steps alone isn't a workout
  }
  const out: AppleWorkout[] = [];
  for (const raw of list.slice(0, 500)) {
    if (!isObj(raw)) continue;
    const name = String(pick(raw, "name", "type", "Type", "workoutActivityType", "activity", "Workout Type") ?? "").replace(/^HKWorkoutActivityType/, "").trim();
    const start = parseWhen(pick(raw, "start", "startDate", "Start Date", "start_date", "date", "Date"));
    if (start && start.getTime() > now.getTime() + 86_400_000) continue; // not from the future
    const when = start ?? now;
    const kind = kindFromApple(name || "workout");
    const title = (name || "Workout").replace(/([a-z])([A-Z])/g, "$1 $2").slice(0, 80);
    const hr = qty(isObj(raw.heartRate) ? pick(raw.heartRate as Obj, "avg", "Avg") : pick(raw, "avgHeartRate", "averageHeartRate", "heartRateAvg"));
    const id = pick(raw, "id", "uuid", "UUID");
    out.push({
      ext_id: id ? `apple:${String(id).slice(0, 80)}` : `apple:${kind}:${when.toISOString().slice(0, 16)}`,
      kind,
      title,
      day: ctDateOf(when.toISOString()),
      start_at: start ? start.toISOString() : null,
      minutes: minutesOf(raw, start),
      distance_mi: miles(pick(raw, "distance", "totalDistance", "Distance", "miles", "Miles")),
      calories: kcal(pick(raw, "activeEnergyBurned", "activeEnergy", "totalEnergyBurned", "calories", "Calories", "energy")),
      avg_hr: hr && hr.n >= 20 && hr.n <= 260 ? Math.round(hr.n) : null,
    });
  }
  return out;
}
