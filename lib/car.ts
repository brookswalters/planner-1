// Car: pure helpers for maintenance, renewals and costs. Owner-only data, never sent to Claude
// (a shop receipt you pick is read by Claude, and only the receipt goes: see car-receipt-read.ts).
// The due rules match car_due_tasks() in supabase/migrations/20270109000000_car.sql.
import { addMonths } from "./health";
import { daysBetween } from "./time";

export type Car = {
  id: string;
  name: string;
  year: number | null;
  make: string | null;
  model: string | null;
  miles: number | null;
  miles_on: string | null;
  miles_per_month: number;
  registration_due: string | null;
  inspection_due: string | null;
  insurance_renews: string | null;
  insurance_months: number;
  notes: string | null;
  active: boolean;
  sort: number;
};
export type CarItem = {
  id: string;
  car_id: string;
  name: string;
  every_miles: number | null;
  every_months: number | null;
  last_done: string | null;
  last_miles: number | null;
  sort: number;
};
export type CarLogKind = "service" | "repair" | "gas" | "wash" | "parts" | "fee" | "other";
export type CarLog = {
  id: string;
  car_id: string;
  item_id: string | null;
  day: string;
  kind: CarLogKind;
  title: string;
  cost: number | null;
  miles: number | null;
  notes: string | null;
};
export const LOG_KINDS: { id: CarLogKind; label: string; emoji: string }[] = [
  { id: "service", label: "Service", emoji: "🔧" },
  { id: "repair", label: "Repair", emoji: "🛠️" },
  { id: "gas", label: "Gas", emoji: "⛽" },
  { id: "wash", label: "Car wash", emoji: "🧽" },
  { id: "parts", label: "Parts", emoji: "🔩" },
  { id: "fee", label: "Fees & tolls", emoji: "🧾" },
  { id: "other", label: "Other", emoji: "🚗" },
];
export const logKindOf = (k: string) => LOG_KINDS.find((x) => x.id === k) ?? LOG_KINDS[LOG_KINDS.length - 1];

/** A sensible starter list; every one can be changed or removed. */
export const STARTER_ITEMS: { name: string; every_miles: number | null; every_months: number | null }[] = [
  { name: "Oil change", every_miles: 5000, every_months: 6 },
  { name: "Tire rotation", every_miles: 7500, every_months: null },
  { name: "Engine air filter", every_miles: 15000, every_months: 24 },
  { name: "Cabin air filter", every_miles: null, every_months: 12 },
  { name: "Wiper blades", every_miles: null, every_months: 12 },
  { name: "Brake check", every_miles: 15000, every_months: 12 },
];

/** Today's odometer guess: the last reading plus the monthly estimate since then. */
export function milesNow(car: Pick<Car, "miles" | "miles_on" | "miles_per_month">, today: string): number | null {
  if (car.miles == null) return null;
  const days = Math.max(0, daysBetween(car.miles_on ?? today, today));
  return car.miles + Math.round((car.miles_per_month * days) / 30.44);
}

export type ItemState = {
  state: "due" | "soon" | "ok" | "unknown";
  /** When it's due by time, if it has a time schedule. */
  dueOn: string | null;
  /** Miles left (negative = over), if it has a mileage schedule and a starting point. */
  milesLeft: number | null;
  label: string;
};

/** Where one maintenance job stands. Due = would be on Today (within 2 weeks or 500 miles). */
export function itemState(item: CarItem, car: Car, today: string): ItemState {
  const now = milesNow(car, today);
  const dueOn = item.every_months ? (item.last_done ? addMonths(item.last_done, item.every_months) : today) : null;
  const milesLeft = item.every_miles && item.last_miles != null && now != null ? item.last_miles + item.every_miles - now : null;
  if (dueOn == null && milesLeft == null) return { state: "unknown", dueOn, milesLeft, label: "Mark it done once to start counting" };
  const days = dueOn ? daysBetween(today, dueOn) : null;
  const due = (days != null && days <= 14) || (milesLeft != null && milesLeft <= 500);
  const soon = !due && ((days != null && days <= 45) || (milesLeft != null && milesLeft <= 1500));
  // When it's due, say only what made it due ("Due: 16 days late"), not the other countdown.
  const byMiles = milesLeft != null && (!due || milesLeft <= 500);
  const byTime = days != null && (!due || days <= 14);
  const parts: string[] = [];
  if (byMiles) parts.push(milesLeft! < 0 ? `${(-milesLeft!).toLocaleString("en-US")} mi over` : `in ${milesLeft!.toLocaleString("en-US")} mi`);
  if (byTime) parts.push(days! < 0 ? `${-days!} day${days === -1 ? "" : "s"} late` : days === 0 ? "today" : days! < 60 ? `in ${days} day${days === 1 ? "" : "s"}` : `in ${Math.round(days! / 30.44)} mo`);
  return { state: due ? "due" : soon ? "soon" : "ok", dueOn, milesLeft, label: `${due ? "Due" : "Next"} ${parts.join(" or ")}` };
}

export function everyLabel(i: Pick<CarItem, "every_miles" | "every_months">): string {
  const parts: string[] = [];
  if (i.every_miles) parts.push(`${i.every_miles.toLocaleString("en-US")} mi`);
  if (i.every_months) parts.push(i.every_months % 12 === 0 ? `${i.every_months / 12} yr` : `${i.every_months} mo`);
  return `Every ${parts.join(" or ")}`;
}

/** Spending from the log: this year, last 12 months, and per category this year. */
export function costSummary(logs: CarLog[], today: string) {
  const year = today.slice(0, 4);
  const yearAgo = addMonths(today, -12);
  const thisYear = logs.filter((l) => l.day.startsWith(year) && l.cost);
  const byKind = new Map<CarLogKind, number>();
  for (const l of thisYear) byKind.set(l.kind, (byKind.get(l.kind) ?? 0) + Number(l.cost));
  const sum = (ls: CarLog[]) => Math.round(ls.reduce((n, l) => n + Number(l.cost ?? 0), 0) * 100) / 100;
  return { year: sum(thisYear), last12: sum(logs.filter((l) => l.day > yearAgo && l.day <= today)), byKind };
}

/** Bills in Money that are about the car: payment, insurance, registration… */
export function isCarBill(b: { name: string; category: string | null }): boolean {
  return /\b(car|auto|vehicle|truck|geico|progressive|state farm|allstate|usaa|toyota|honda|ford|chevy|chevrolet|tesla|nissan|hyundai|kia|subaru|bmw|mercedes|audi|lexus|mazda|jeep|carmax|carvana|ally auto|dmv|tolls?)\b/i.test(`${b.name} ${b.category ?? ""}`);
}

export const carTitle = (c: Pick<Car, "name" | "year" | "make" | "model">) => [c.year, c.make, c.model].filter(Boolean).join(" ") || c.name;
