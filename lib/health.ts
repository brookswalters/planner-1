// Health: pure helpers for the Health page. Owner-only data; nothing here is ever sent to Claude.
import { addDays, daysBetween } from "./time";

export type ProviderKind = "doctor" | "dentist" | "eye" | "specialist" | "therapist" | "pharmacy" | "other";
export const PROVIDER_KINDS: { id: ProviderKind; label: string; emoji: string; checkup: number | null }[] = [
  { id: "doctor", label: "Doctor", emoji: "🩺", checkup: 12 },
  { id: "dentist", label: "Dentist", emoji: "🦷", checkup: 6 },
  { id: "eye", label: "Eye doctor", emoji: "👓", checkup: 12 },
  { id: "specialist", label: "Specialist", emoji: "🏥", checkup: null },
  { id: "therapist", label: "Therapist", emoji: "💬", checkup: null },
  { id: "pharmacy", label: "Pharmacy", emoji: "💊", checkup: null },
  { id: "other", label: "Other", emoji: "➕", checkup: null },
];
export const kindOf = (k: string) => PROVIDER_KINDS.find((x) => x.id === k) ?? PROVIDER_KINDS[PROVIDER_KINDS.length - 1];

export type Provider = {
  id: string;
  name: string;
  kind: ProviderKind;
  phone: string | null;
  address: string | null;
  portal_url: string | null;
  notes: string | null;
  checkup_every_months: number | null;
  sort: number;
};
export type Visit = {
  id: string;
  provider_id: string | null;
  visit_on: string;
  visit_time: string | null;
  reason: string;
  notes: string | null;
  task_id: string | null;
};
export type Med = {
  id: string;
  name: string;
  dose: string | null;
  kind: "med" | "vitamin";
  every_days: number;
  remind: boolean;
  last_taken: string | null;
  doses_left: number | null;
  refill_doses: number | null;
  refill_at: number;
  notes: string | null;
  active: boolean;
};
export type LogKind = "symptom" | "sick" | "injury" | "mood" | "measure" | "note";
export const LOG_KINDS: { id: LogKind; label: string; emoji: string }[] = [
  { id: "symptom", label: "Symptom", emoji: "🤒" },
  { id: "sick", label: "Sick", emoji: "🤧" },
  { id: "injury", label: "Injury", emoji: "🩹" },
  { id: "mood", label: "How I feel", emoji: "🙂" },
  { id: "measure", label: "Numbers", emoji: "📏" },
  { id: "note", label: "Note", emoji: "📝" },
];
export const logKindOf = (k: string) => LOG_KINDS.find((x) => x.id === k) ?? LOG_KINDS[LOG_KINDS.length - 1];
export type LogEntry = {
  id: string;
  day: string;
  kind: LogKind;
  text: string | null;
  severity: number | null;
  ended_on: string | null;
  weight_lbs: number | null;
  bp_sys: number | null;
  bp_dia: number | null;
  heart_rate: number | null;
  temp_f: number | null;
};
export type HealthInfo = {
  allergies: string | null;
  conditions: string | null;
  surgeries: string | null;
  blood_type: string | null;
  insurance: string | null;
  emergency: string | null;
  notes: string | null;
};
export const INFO_FIELDS: { key: keyof HealthInfo; label: string; hint: string; short?: boolean }[] = [
  { key: "allergies", label: "Allergies", hint: "Penicillin (hives), peanuts…" },
  { key: "conditions", label: "Conditions", hint: "Asthma, migraines…" },
  { key: "blood_type", label: "Blood type", hint: "O+", short: true },
  { key: "surgeries", label: "Surgeries & history", hint: "Appendix out (2019)…" },
  { key: "insurance", label: "Insurance", hint: "Plan name, member ID, group number, phone" },
  { key: "emergency", label: "Emergency contacts", hint: "Name, relationship, phone" },
  { key: "notes", label: "Other notes", hint: "Organ donor, glasses prescription…" },
];

/** Upcoming visits (soonest first) and past ones (latest first). */
export function splitVisits(visits: Visit[], today: string) {
  const key = (v: Visit) => v.visit_on + (v.visit_time ?? "");
  return {
    upcoming: visits.filter((v) => v.visit_on >= today).sort((a, b) => key(a).localeCompare(key(b))),
    past: visits.filter((v) => v.visit_on < today).sort((a, b) => key(b).localeCompare(key(a))),
  };
}

/** Add whole months to a YYYY-MM-DD date, clamping to the month's last day (Aug 31 + 6 months = Feb 28). */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

export type CheckupState =
  | { state: "none" } // no schedule
  | { state: "booked"; on: string } // a visit is on the calendar
  | { state: "never" } // schedule but no visit yet
  | { state: "ok"; due: string }
  | { state: "due"; due: string };

/** Where a provider's regular checkup stands. Mirrors health_due_tasks in SQL. */
export function checkupState(p: Provider, visits: Visit[], today: string): CheckupState {
  if (!p.checkup_every_months) return { state: "none" };
  const mine = visits.filter((v) => v.provider_id === p.id);
  const next = mine.filter((v) => v.visit_on > today).sort((a, b) => a.visit_on.localeCompare(b.visit_on))[0];
  if (next) return { state: "booked", on: next.visit_on };
  const last = mine.filter((v) => v.visit_on <= today).sort((a, b) => b.visit_on.localeCompare(a.visit_on))[0];
  if (!last) return { state: "never" };
  const due = addMonths(last.visit_on, p.checkup_every_months);
  return due <= today ? { state: "due", due } : { state: "ok", due };
}

/** Next dose date for a med, or null when it isn't on a schedule yet (never taken = today). */
export function nextDose(m: Med, today: string): string {
  return m.last_taken ? addDays(m.last_taken, m.every_days) : today;
}
export const takenToday = (m: Med, today: string) => m.last_taken === today;
export const lowSupply = (m: Med) => m.doses_left != null && m.doses_left <= m.refill_at;

export function everyLabel(days: number): string {
  if (days === 1) return "Daily";
  if (days === 7) return "Weekly";
  if (days === 14) return "Every 2 weeks";
  if (days % 30 === 0) return days === 30 ? "Monthly" : `Every ${days / 30} months`;
  return `Every ${days} days`;
}

/** "3 weeks", "5 days" — how long something has been going on (or lasted). */
export function spanLabel(from: string, to: string): string {
  const d = daysBetween(from, to);
  if (d <= 0) return "today";
  if (d === 1) return "1 day";
  if (d < 14) return `${d} days`;
  if (d < 60) return `${Math.round(d / 7)} weeks`;
  if (d < 730) return `${Math.round(d / 30)} months`;
  return `${Math.round(d / 365)} years`;
}

/** The numbers on a log entry, as one short line ("165.2 lb · 118/76 · 72 bpm · 99.1°F"). */
export function measures(e: LogEntry): string {
  const parts: string[] = [];
  if (e.weight_lbs != null) parts.push(`${Number(e.weight_lbs)} lb`);
  if (e.bp_sys != null && e.bp_dia != null) parts.push(`${e.bp_sys}/${e.bp_dia}`);
  if (e.heart_rate != null) parts.push(`${e.heart_rate} bpm`);
  if (e.temp_f != null) parts.push(`${Number(e.temp_f)}°F`);
  return parts.join(" · ");
}

/** The info card as plain text, for copying into a form or a message. Empty fields are left out. */
export function infoText(info: HealthInfo, meds: Med[], name: string | null): string {
  const lines: string[] = [name ? `Medical info: ${name}` : "Medical info"];
  for (const f of INFO_FIELDS) {
    const v = info[f.key]?.trim();
    if (v) lines.push(`${f.label}: ${v}`);
  }
  const active = meds.filter((m) => m.active);
  if (active.length) lines.push(`Medications: ${active.map((m) => m.name + (m.dose ? ` ${m.dose}` : "")).join(", ")}`);
  return lines.join("\n");
}

/** Optional phone number to a tel: link (digits and a leading +), or null. */
export function telHref(phone: string | null): string | null {
  const d = (phone ?? "").replace(/[^\d+]/g, "");
  return d.replace(/\D/g, "").length >= 7 ? `tel:${d}` : null;
}

/** Only http(s) links are shown as links. */
export function safeUrl(u: string | null): string | null {
  if (!u) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}
