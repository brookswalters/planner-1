// Hank (dog care): pure helpers shared by the page, the Today tile and tests.
import { addDays, daysBetween } from "./time";

export type Species = "dog" | "cat" | "other";
export type Pet = { id: string; name: string; money_category?: string | null; species?: Species; sort?: number };
export const SPECIES: { id: Species; label: string; emoji: string }[] = [
  { id: "dog", label: "Dog", emoji: "🐕" },
  { id: "cat", label: "Cat", emoji: "🐈" },
  { id: "other", label: "Other", emoji: "🐾" },
];
export const petEmoji = (p: Pick<Pet, "species"> | null | undefined) => SPECIES.find((s) => s.id === (p?.species ?? "dog"))?.emoji ?? "🐾";
export type CareItem = { id: string; pet_id: string; label: string; sort: number; archived: boolean };
export type PetMed = {
  id: string;
  pet_id: string;
  name: string;
  every_days: number;
  last_given: string | null;
  doses_left: number | null;
  refill_doses: number | null;
  active: boolean;
};
export type VetVisit = {
  id: string;
  pet_id: string;
  visit_on: string;
  reason: string;
  notes: string | null;
  task_id: string | null;
  cost?: number | null;
  transaction_id?: string | null;
  /** The linked Money transaction (embedded), when there is one. */
  txn?: { import_key: string | null; description: string; posted_on: string } | null;
};
export type Weight = { id: string; pet_id: string; day: string; lbs: number };

export const STARTER_CHECKLIST: Record<Species, string[]> = {
  dog: ["Breakfast", "Dinner", "Meds", "Walk"],
  cat: ["Breakfast", "Dinner", "Fresh water", "Litter box"],
  other: ["Food", "Water"],
};
export const STARTER_MEDS: Record<Species, { name: string; every_days: number }[]> = {
  dog: [
    { name: "Flea & tick", every_days: 30 },
    { name: "Heartworm", every_days: 30 },
  ],
  cat: [{ name: "Flea treatment", every_days: 30 }],
  other: [],
};
export const EVERY_OPTIONS = [
  { days: 1, label: "Daily" },
  { days: 7, label: "Weekly" },
  { days: 14, label: "Every 2 weeks" },
  { days: 30, label: "Monthly" },
  { days: 90, label: "Every 3 months" },
  { days: 365, label: "Yearly" },
];
export const everyLabel = (d: number) => EVERY_OPTIONS.find((o) => o.days === d)?.label ?? `Every ${d} days`;

export type MedStatus = {
  due: string | null;
  daysUntil: number | null;
  text: string;
  tone: "ok" | "soon" | "due" | "unknown";
  refill: boolean;
};

/** When a med is next due and how to say it. */
export function medStatus(m: PetMed, today: string): MedStatus {
  const refill = m.doses_left !== null && m.doses_left <= 1;
  if (!m.last_given) return { due: null, daysUntil: null, text: "Set when it was last given", tone: "unknown", refill };
  const due = addDays(m.last_given, m.every_days);
  const n = daysBetween(today, due);
  const text = n < 0 ? `Overdue ${-n} day${n === -1 ? "" : "s"}` : n === 0 ? "Due today" : n === 1 ? "Due tomorrow" : `Due in ${n} days`;
  return { due, daysUntil: n, text, tone: n <= 0 ? "due" : n <= 3 ? "soon" : "ok", refill };
}

/** Upcoming visits soonest first, then past visits newest first. */
export function splitVisits(visits: VetVisit[], today: string) {
  const upcoming = visits.filter((v) => v.visit_on >= today).sort((a, b) => a.visit_on.localeCompare(b.visit_on));
  const past = visits.filter((v) => v.visit_on < today).sort((a, b) => b.visit_on.localeCompare(a.visit_on));
  return { upcoming, past };
}

/** Latest weight and the change from the one before it. */
export function weightTrend(weights: Weight[]) {
  const sorted = [...weights].sort((a, b) => a.day.localeCompare(b.day));
  const last = sorted.at(-1) ?? null;
  const prev = sorted.at(-2) ?? null;
  const change = last && prev ? Math.round((Number(last.lbs) - Number(prev.lbs)) * 10) / 10 : null;
  return { sorted, last, prev, change };
}

/** The one line the Today tile shows under the checklist: the most pressing thing coming up. */
export function nextUp(meds: PetMed[], visits: VetVisit[], today: string, prettyDate: (d: string) => string): string | null {
  const items: { days: number; text: string }[] = [];
  for (const m of meds.filter((x) => x.active)) {
    const s = medStatus(m, today);
    if (s.refill) items.push({ days: -1, text: `Refill ${m.name}` });
    if (s.daysUntil !== null && s.daysUntil <= 7) items.push({ days: s.daysUntil, text: `${m.name}: ${s.text.toLowerCase()}` });
  }
  const v = splitVisits(visits, today).upcoming[0];
  if (v && daysBetween(today, v.visit_on) <= 14)
    items.push({ days: daysBetween(today, v.visit_on), text: `Vet ${prettyDate(v.visit_on)}: ${v.reason}` });
  items.sort((a, b) => a.days - b.days);
  return items.length
    ? items
        .slice(0, 2)
        .map((i) => i.text)
        .join(" · ")
    : null;
}

export const parseLbs = (s: string) => {
  const n = Number(s.replace(/[^\d.]/g, ""));
  return Number.isFinite(n) && n > 0 && n < 400 ? Math.round(n * 10) / 10 : null;
};

/** A vet bill typed by hand: "$1,245.50" → 1245.5. Blank → null; nonsense → undefined. */
export const parseCost = (s: string): number | null | undefined => {
  const t = s.trim();
  if (!t) return null;
  if (!/^\$?\s*[\d,]*\.?\d{0,2}$/.test(t)) return undefined;
  const n = Number(t.replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n >= 0 && n < 100000 ? Math.round(n * 100) / 100 : undefined;
};

/** Vet spending in a calendar year (visits with a cost). */
export function vetYearTotal(visits: VetVisit[], year: string) {
  const paid = visits.filter((v) => v.visit_on.startsWith(year + "-") && Number(v.cost ?? 0) > 0);
  return { total: Math.round(paid.reduce((a, v) => a + Number(v.cost), 0) * 100) / 100, count: paid.length };
}

/** Where a visit's cost stands in Money. */
export function vetMoneyState(v: VetVisit): "none" | "app" | "card" {
  if (!v.transaction_id) return "none";
  return v.txn?.import_key === `vet:${v.id}` ? "app" : "card";
}

export type Charge = { id: string; posted_on: string; description: string; amount: number; import_key: string | null };

const shift = (d: string, n: number) => {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
/** Window in which the bank posts a vet charge: a few days before (pre-pay) to ten days after. */
export const chargeWindow = (visitOn: string) => ({ from: shift(visitOn, -3), to: shift(visitOn, 10) });

/**
 * Card charges (from the bank import) that look like this visit's bill: same amount, posted near the
 * visit date, and not already linked to another visit. Closest date first.
 */
export function chargeMatches(v: VetVisit, charges: Charge[], linked: Set<string>): Charge[] {
  const cost = Number(v.cost ?? 0);
  if (!(cost > 0) || vetMoneyState(v) === "card") return [];
  const { from, to } = chargeWindow(v.visit_on);
  const gap = (c: Charge) => Math.abs(new Date(c.posted_on).getTime() - new Date(v.visit_on).getTime());
  return charges
    .filter(
      (c) =>
        Math.abs(Number(c.amount) + cost) < 0.005 &&
        c.posted_on >= from &&
        c.posted_on <= to &&
        !(c.import_key ?? "").startsWith("vet:") &&
        !linked.has(c.id),
    )
    .sort((a, b) => gap(a) - gap(b));
}

/** The category vet bills go under: the dog's saved one, else an existing pet-ish category, else "Pets". */
export function vetCategory(saved: string | null | undefined, categories: string[]) {
  return saved || categories.find((c) => /^pets?\b|\bpet care\b|\bvet/i.test(c)) || "Pets";
}
