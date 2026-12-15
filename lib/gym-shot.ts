// Gym screenshot items: cleaned up and checked, shared by the server and the review sheet.
import { WORKOUT_KINDS, type WorkoutKind } from "./gym";

export type GymShotItem = {
  date: string;
  time: string | null;
  title: string;
  kind: WorkoutKind;
  minutes: number | null;
  place: string | null;
  /** Upcoming reservation: becomes a Today task on its day. Otherwise it's a visit that happened. */
  booked: boolean;
};

const ymd = /^\d{4}-\d{2}-\d{2}$/;
const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Keep well-formed items. Anything dated after today is a booking; a "booking" in the past happened. */
export function validateGymShot(raw: unknown[], today: string): GymShotItem[] {
  const out: GymShotItem[] = [];
  for (const r of raw.slice(0, 200)) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const date = String(o.date ?? "");
    if (!ymd.test(date) || Number.isNaN(Date.parse(date))) continue;
    const title = String(o.title ?? "").trim().slice(0, 80) || "Gym visit";
    const kind = (WORKOUT_KINDS.some((k) => k.id === o.kind) ? o.kind : "other") as WorkoutKind;
    const time = typeof o.time === "string" && hhmm.test(o.time) ? o.time : null;
    const m = Number(o.minutes);
    const minutes = o.minutes != null && Number.isFinite(m) && m > 0 && m <= 600 ? Math.round(m) : null;
    const place = typeof o.place === "string" && o.place.trim() ? o.place.trim().slice(0, 80) : null;
    const booked = date > today ? true : date < today ? false : !!o.booked;
    out.push({ date, time, title, kind, minutes, place, booked });
  }
  return out.sort((a, b) => (a.date + (a.time ?? "")).localeCompare(b.date + (b.time ?? "")));
}

/** Same visit read twice (or from two screenshots) keeps one row, even if its type was changed before saving. */
export const shotExtId = (i: Pick<GymShotItem, "date" | "time" | "title">) => `shot:${i.date}:${i.time ?? ""}:${i.title.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 60)}`;
