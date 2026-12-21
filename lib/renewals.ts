// Renewals & expirations (pure): what runs out in the next year, when to start on it, and the passport check
// against upcoming trips. From Documents and Car. Private; nothing here is sent anywhere.
import type { Car } from "./car";
import { isPassport, kindOf, leadFor, type Doc, type DocKind } from "./documents";
import { addDays, daysBetween } from "./time";

/** Common things that run out, for one-tap adding (no file needed). */
export const RENEW_PRESETS: { title: string; kind: DocKind; months: number }[] = [
  { title: "Driver's license", kind: "id", months: 96 },
  { title: "Passport", kind: "id", months: 120 },
  { title: "Global Entry / TSA PreCheck", kind: "id", months: 60 },
  { title: "Renters or home insurance", kind: "insurance", months: 12 },
  { title: "Warehouse club membership", kind: "other", months: 12 },
  { title: "Fishing or hunting license", kind: "other", months: 12 },
  { title: "Professional license or certification", kind: "other", months: 24 },
  { title: "Domain name", kind: "other", months: 12 },
  { title: "Lease ends", kind: "other", months: 12 },
];

/** How often a document repeats, for the form. */
export const REPEATS: { months: number | null; label: string }[] = [
  { months: null, label: "Doesn't repeat" },
  { months: 12, label: "Every year" },
  { months: 24, label: "Every 2 years" },
  { months: 36, label: "Every 3 years" },
  { months: 48, label: "Every 4 years" },
  { months: 60, label: "Every 5 years" },
  { months: 96, label: "Every 8 years" },
  { months: 120, label: "Every 10 years" },
];
export const REMINDS: { days: number | null; label: string }[] = [
  { days: null, label: "The usual time ahead" },
  { days: 14, label: "2 weeks ahead" },
  { days: 30, label: "1 month ahead" },
  { days: 60, label: "2 months ahead" },
  { days: 90, label: "3 months ahead" },
  { days: 180, label: "6 months ahead" },
];

/** Add whole months to a date, keeping the day (Jan 31 + 1 month → Feb 28). */
export function plusMonths(date: string, months: number) {
  const [y, m, d] = date.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  const out = new Date(Date.UTC(y, m - 1 + months, Math.min(d, last)));
  return out.toISOString().slice(0, 10);
}

/** The next expiry once renewed: one period past the old date, and past today if you're late. */
export function nextExpiry(expires: string, months: number, today: string) {
  let d = plusMonths(expires, months);
  while (d <= today) d = plusMonths(d, months);
  return d;
}

export type Renewal = {
  key: string;
  title: string;
  day: string;
  days: number; // from today; negative = already past
  lead: number; // how many days ahead you want to know
  what: string; // "Expires", "Renews", "registration"...
  source: "doc" | "car";
  doc?: Doc;
  href: string;
};

type CarDates = Pick<Car, "id" | "name" | "active" | "registration_due" | "inspection_due" | "insurance_renews">;

/**
 * Everything that runs out from 30 days ago through a year ahead, soonest first. Warranties and return windows
 * that already ended are left out (nothing to renew); IDs, insurance and the rest stay until you renew them.
 */
export function upcomingRenewals(docs: Doc[], cars: CarDates[], today: string, ahead = 365): Renewal[] {
  const from = addDays(today, -30);
  const to = addDays(today, ahead);
  const out: Renewal[] = [];
  for (const d of docs) {
    if (!d.expires_on || d.expires_on > to) continue;
    const past = d.expires_on < today;
    if (past && (d.kind === "warranty" || d.kind === "receipt" || d.kind === "manual")) continue;
    if (past && d.expires_on < from && !d.renew_months) continue; // long gone and not a repeating one
    out.push({ key: `d:${d.id}`, title: d.title, day: d.expires_on, days: daysBetween(today, d.expires_on), lead: leadFor(d), what: kindOf(d.kind).expiresLabel, source: "doc", doc: d, href: "/documents" });
  }
  for (const c of cars) {
    if (!c.active) continue;
    for (const [day, what] of [
      [c.registration_due, "Registration"],
      [c.inspection_due, "Inspection"],
      [c.insurance_renews, "Insurance renews"],
    ] as const) {
      if (!day || day > to || day < from) continue;
      out.push({ key: `c:${c.id}:${what}`, title: `${c.name}: ${what.toLowerCase()}`, day, days: daysBetween(today, day), lead: 30, what, source: "car", href: "/car" });
    }
  }
  return out.sort((a, b) => a.day.localeCompare(b.day) || a.title.localeCompare(b.title));
}

/** Where a renewal is: in its reminder window, in the last 2 weeks, or past. Null when it's not time yet. */
export function stage(r: Pick<Renewal, "days" | "lead">): "start" | "final" | "late" | null {
  if (r.days < 0) return "late";
  if (r.days <= 14) return "final";
  if (r.days <= r.lead) return "start";
  return null;
}

export type Trip = { id: string; destination: string; start_on: string | null; end_on: string | null };

/**
 * Many countries want a passport good for 6 months past your stay. For each trip in the next 18 months, flag it
 * when your passport runs out before then (or already has). Only when you've added a passport.
 */
export function passportCheck(docs: Doc[], trips: Trip[], today: string) {
  const passports = docs.filter((d) => isPassport(d) && d.expires_on).sort((a, b) => b.expires_on!.localeCompare(a.expires_on!));
  const p = passports[0];
  if (!p) return [];
  const horizon = addDays(today, 548);
  return trips
    .filter((t) => t.start_on && t.start_on >= today && t.start_on <= horizon)
    .map((t) => ({ trip: t, passport: p, needs: plusMonths(t.end_on ?? t.start_on!, 6) }))
    .filter((x) => x.passport.expires_on! < x.needs)
    .sort((a, b) => a.trip.start_on!.localeCompare(b.trip.start_on!));
}

/** The passport check as one line: the first trip it affects, and how many more. Null when all is well. */
export function passportNote(docs: Doc[], trips: Trip[], today: string) {
  const hits = passportCheck(docs, trips, today);
  if (!hits.length) return null;
  const more = hits.length - 1;
  const first = hits[0];
  return {
    passport: first.passport,
    trips: hits.map((x) => x.trip),
    title: `Passport before ${first.trip.destination}${more ? ` and ${more} more trip${more === 1 ? "" : "s"}` : ""}`,
  };
}
