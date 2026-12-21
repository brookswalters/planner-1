// Check-ups due (pure): doctors with a checkup schedule plus your own check-ups (flu shot, blood work...), in one
// list with what's due, coming up, booked or needs a first date. Owner-only Health data; never sent to Claude.
import { addMonths, checkupState, kindOf, type Provider, type Visit } from "./health";
import { daysBetween } from "./time";

export type Checkup = { id: string; name: string; every_months: number; last_on: string | null; notes: string | null };

/** Ideas to add, each with a common interval you can change. */
export const CHECKUP_PRESETS: { name: string; months: number; emoji: string; covers?: Provider["kind"] }[] = [
  { name: "Flu shot", months: 12, emoji: "💉" },
  { name: "Tetanus booster", months: 120, emoji: "💉" },
  { name: "Blood work", months: 12, emoji: "🩸" },
  { name: "Skin check", months: 12, emoji: "🔍" },
  { name: "Physical", months: 12, emoji: "🩺", covers: "doctor" },
  { name: "Dental cleaning", months: 6, emoji: "🦷", covers: "dentist" },
  { name: "Eye exam", months: 12, emoji: "👓", covers: "eye" },
];
export const EVERY: { months: number; label: string }[] = [
  { months: 3, label: "Every 3 months" },
  { months: 6, label: "Every 6 months" },
  { months: 12, label: "Every year" },
  { months: 24, label: "Every 2 years" },
  { months: 36, label: "Every 3 years" },
  { months: 60, label: "Every 5 years" },
  { months: 120, label: "Every 10 years" },
];
export const everyText = (m: number) => EVERY.find((e) => e.months === m)?.label ?? `Every ${m} months`;

/** How far ahead "coming up" starts: enough time to get an appointment. */
export const HEADS_UP = 30;

export type CheckState = "due" | "soon" | "never" | "booked" | "ok";
export type CheckItem = {
  key: string;
  name: string;
  emoji: string;
  every: number;
  state: CheckState;
  /** Next due date (due/soon/ok), or the booked visit's date. */
  day: string | null;
  last: string | null;
  days: number | null;
  provider?: Provider;
  checkup?: Checkup;
};

const RANK: Record<CheckState, number> = { due: 0, soon: 1, never: 2, booked: 3, ok: 4 };

function stateFor(due: string, today: string): CheckState {
  const n = daysBetween(today, due);
  return n <= 0 ? "due" : n <= HEADS_UP ? "soon" : "ok";
}

/** Every check-up, most urgent first: due, coming up (30 days), needs a first date, booked, then the rest by date. */
export function checkupList(providers: Provider[], visits: Visit[], checkups: Checkup[], today: string): CheckItem[] {
  const out: CheckItem[] = [];
  for (const p of providers) {
    if (!p.checkup_every_months) continue;
    const c = checkupState(p, visits, today);
    const last = visits.filter((v) => v.provider_id === p.id && v.visit_on <= today).sort((a, b) => b.visit_on.localeCompare(a.visit_on))[0]?.visit_on ?? null;
    const base = { key: `p:${p.id}`, name: p.name, emoji: kindOf(p.kind).emoji, every: p.checkup_every_months, last, provider: p };
    if (c.state === "booked") out.push({ ...base, state: "booked", day: c.on, days: daysBetween(today, c.on) });
    else if (c.state === "never") out.push({ ...base, state: "never", day: null, days: null });
    else if (c.state === "due" || c.state === "ok") out.push({ ...base, state: stateFor(c.due, today), day: c.due, days: daysBetween(today, c.due) });
  }
  for (const k of checkups) {
    const preset = CHECKUP_PRESETS.find((x) => x.name.toLowerCase() === k.name.toLowerCase());
    const base = { key: `c:${k.id}`, name: k.name, emoji: preset?.emoji ?? "🗓️", every: k.every_months, last: k.last_on, checkup: k };
    if (!k.last_on) out.push({ ...base, state: "never", day: null, days: null });
    else {
      const due = addMonths(k.last_on, k.every_months);
      out.push({ ...base, state: stateFor(due, today), day: due, days: daysBetween(today, due) });
    }
  }
  return out.sort((a, b) => RANK[a.state] - RANK[b.state] || (a.day ?? "").localeCompare(b.day ?? "") || a.name.localeCompare(b.name));
}

/** Presets worth offering: not added yet, and not already covered by a doctor with a checkup schedule. */
export function presetsToOffer(providers: Provider[], checkups: Checkup[]) {
  return CHECKUP_PRESETS.filter(
    (p) => !checkups.some((c) => c.name.toLowerCase() === p.name.toLowerCase()) && !(p.covers && providers.some((x) => x.kind === p.covers && x.checkup_every_months)),
  );
}

/**
 * What Today should mention: due or coming up. Doctors that already have an open "Book a checkup" task are left
 * to that task, so nothing shows twice.
 */
export function todayCheckups(items: CheckItem[], openTaskProviders: Set<string>) {
  return items.filter((i) => (i.state === "due" || i.state === "soon") && !(i.provider && openTaskProviders.has(i.provider.id)));
}

/** "Due since Mar 3", "Due in 12 days", "Booked Apr 2"... */
export function checkLine(i: CheckItem, pretty: (d: string) => string) {
  switch (i.state) {
    case "due":
      return i.days === 0 ? "Due today" : `Due since ${pretty(i.day!)}`;
    case "soon":
      return `Due in ${i.days} day${i.days === 1 ? "" : "s"}`;
    case "booked":
      return `Booked ${pretty(i.day!)}`;
    case "never":
      return "When did you last go?";
    default:
      return `Next around ${pretty(i.day!)}`;
  }
}
