// Bill & renewal radar: what's coming due in the next few weeks, from Money, Car, Health and pets.
// Pure and client-only. Nothing here is sent anywhere.
import { itemState, type Car, type CarItem } from "@/lib/car";
import { kindOf, leadFor, type Doc } from "@/lib/documents";
import { medStatus, type PetMed } from "@/lib/hank";
import { addMonths, datesInMonth, type Recurring } from "@/lib/money";
import { shotDue, type PetShot } from "@/lib/pet-shots";
import { passportNote, type Trip } from "@/lib/renewals";
import { addDays, daysBetween } from "@/lib/time";

export type RadarKind = "bill" | "subscription" | "car" | "refill" | "pet" | "document";
export type RadarItem = {
  key: string;
  day: string;
  kind: RadarKind;
  title: string;
  /** Dollars going out, when known. */
  amount?: number;
  note?: string;
  href: string;
};

export const RADAR_DAYS = 30;

/** The next date a recurring bill hits on or after `today` (within ~3 months), or null. */
export function nextBillDay(r: Pick<Recurring, "freq" | "day" | "anchor" | "end_on">, today: string): string | null {
  for (let i = 0; i < 3; i++) {
    const d = datesInMonth(r, addMonths(today.slice(0, 7), i), today)[0];
    if (d) return d;
  }
  return null;
}

type HealthMed = { id: string; name: string; every_days: number; doses_left: number | null; refill_at: number; active: boolean };
type Pet = { id: string; name: string };

/** Everything due from `today` through today + days (and anything already late), soonest first. */
export function radarItems(
  src: {
    recurring: Recurring[];
    cars: Car[];
    carItems: CarItem[];
    meds: HealthMed[];
    petMeds: PetMed[];
    pets: Pet[];
    docs?: (Pick<Doc, "id" | "kind" | "title" | "expires_on"> & Partial<Pick<Doc, "remind_days">>)[];
    trips?: Trip[];
    petShots?: PetShot[];
  },
  today: string,
  days = RADAR_DAYS,
): RadarItem[] {
  const end = addDays(today, days);
  const out: RadarItem[] = [];
  for (const r of src.recurring) {
    if (!r.active || !(r.kind === "bill" || r.kind === "card")) continue;
    const d = nextBillDay(r, today);
    if (!d || d > end) continue;
    const sub = !r.in_forecast || /subscri|stream/i.test(r.category ?? "");
    out.push({
      key: `m:${r.id}`,
      day: d,
      kind: sub ? "subscription" : "bill",
      title: r.name,
      amount: Math.abs(Number(r.amount)),
      note: r.autopay ? "Autopay" : undefined,
      href: "/money",
    });
  }
  for (const c of src.cars) {
    if (!c.active) continue;
    const dates: [string | null, string][] = [
      [c.registration_due, "registration"],
      [c.inspection_due, "inspection"],
      [c.insurance_renews, "insurance renews"],
    ];
    for (const [d, what] of dates)
      if (d && d <= end) out.push({ key: `c:${c.id}:${what}`, day: d < today ? today : d, kind: "car", title: `${c.name} ${what}`, note: d < today ? `Was due ${d}` : undefined, href: "/car" });
    for (const i of src.carItems) {
      if (i.car_id !== c.id) continue;
      const s = itemState(i, c, today);
      if (s.state !== "due") continue;
      const day = s.dueOn && s.dueOn > today ? s.dueOn : today;
      if (day <= end) out.push({ key: `ci:${i.id}`, day, kind: "car", title: `${c.name}: ${i.name}`, note: s.label, href: "/car" });
    }
  }
  for (const m of src.meds) {
    if (!m.active || m.doses_left == null) continue;
    const left = Math.max(0, m.doses_left - m.refill_at);
    const day = addDays(today, left * m.every_days);
    if (day <= end) out.push({ key: `h:${m.id}`, day, kind: "refill", title: `Refill ${m.name}`, note: `${m.doses_left} left`, href: "/health" });
  }
  const petName = new Map(src.pets.map((p) => [p.id, p.name]));
  for (const m of src.petMeds) {
    if (!m.active) continue;
    const s = medStatus(m, today);
    const who = petName.get(m.pet_id) ?? "Pet";
    if (s.refill) out.push({ key: `pr:${m.id}`, day: today, kind: "pet", title: `Refill ${who}'s ${m.name}`, href: "/pets" });
    // Monthly-ish meds (flea, heartworm) are worth seeing ahead; daily ones are just noise here.
    if (m.every_days >= 28 && s.due && s.due <= end)
      out.push({ key: `pd:${m.id}`, day: s.due < today ? today : s.due, kind: "pet", title: `${who}: ${m.name}`, note: s.text, href: "/pets" });
  }
  for (const sh of src.petShots ?? []) {
    const due = shotDue(sh);
    if (!due || due > end) continue;
    const who = src.pets.find((p) => p.id === sh.pet_id)?.name ?? "Pet";
    out.push({ key: `ps:${sh.id}`, day: due < today ? today : due, kind: "pet", title: `${who}: ${sh.name}`, note: due < today ? "Overdue" : "Due", href: `/pets?pet=${sh.pet_id}` });
  }
  for (const d of src.docs ?? []) {
    if (!d.expires_on || d.expires_on < today) continue;
    // On the full radar, IDs show months ahead (renewing takes a while); the week view keeps to its week.
    const lead = days >= RADAR_DAYS ? Math.max(days, leadFor(d)) : days;
    if (d.expires_on > addDays(today, lead)) continue;
    out.push({ key: `d:${d.id}`, day: d.expires_on, kind: "document", title: d.title, note: kindOf(d.kind).expiresLabel, href: "/documents" });
  }
  // A passport that runs out too close to a trip shows on the full radar now, while there's time to renew.
  const pn = days >= RADAR_DAYS ? passportNote((src.docs ?? []) as Doc[], src.trips ?? [], today) : null;
  if (pn) out.push({ key: `pt:${pn.passport.id}`, day: today, kind: "document", title: pn.title, note: "Renew it if the trip needs a passport", href: "/documents" });
  return out.sort((a, b) => a.day.localeCompare(b.day) || a.title.localeCompare(b.title));
}

/** Totals for a window: how many things and how much money goes out. */
export function radarSum(items: RadarItem[], today: string, days: number) {
  const inWin = items.filter((i) => daysBetween(today, i.day) <= days);
  return { count: inWin.length, dollars: inWin.reduce((s, i) => s + (i.amount ?? 0), 0) };
}
