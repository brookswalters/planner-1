// Apartment search: listings you're both looking at, each person's take, and how they stack up against
// what you need. Pure helpers; no Money data is read here.

export type AptStatus = "saved" | "tour" | "toured" | "applied" | "approved" | "signed" | "passed" | "gone";
export type Pets = "yes" | "cats" | "dogs" | "no";
export type Laundry = "unit" | "building" | "none";
export type Parking = "garage" | "lot" | "street" | "none";

export type AptListing = {
  id: string;
  scope: string;
  added_by: string | null;
  name: string;
  url: string | null;
  rent: number | null;
  fees_month: number | null;
  deposit: number | null;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  available_on: string | null;
  lease_months: number | null;
  pets: Pets | null;
  pet_rent: number | null;
  pet_fee: number | null;
  laundry: Laundry | null;
  parking: Parking | null;
  commute_min: number | null;
  status: AptStatus;
  tour_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type AptTake = {
  id: string;
  listing_id: string;
  user_id: string;
  kind: "pro" | "con" | "rating";
  text: string | null;
  rating: number | null;
  created_at: string;
};

export type AptSettings = {
  scope?: string;
  max_rent: number | null;
  min_beds: number | null;
  move_by: string | null;
  need_pets: boolean;
  need_laundry: boolean;
  need_parking: boolean;
  max_commute: number | null;
};

export const STATUSES: { id: AptStatus; label: string }[] = [
  { id: "saved", label: "Saved" },
  { id: "tour", label: "Tour booked" },
  { id: "toured", label: "Toured" },
  { id: "applied", label: "Applied" },
  { id: "approved", label: "Approved" },
  { id: "signed", label: "Signed 🎉" },
  { id: "passed", label: "Passed" },
  { id: "gone", label: "Gone" },
];
export const statusLabel = (s: AptStatus) => STATUSES.find((x) => x.id === s)?.label ?? s;
export const isOut = (s: AptStatus) => s === "passed" || s === "gone";

export const PETS_LABEL: Record<Pets, string> = { yes: "Pets OK", cats: "Cats only", dogs: "Dogs OK", no: "No pets" };
export const LAUNDRY_LABEL: Record<Laundry, string> = { unit: "In-unit laundry", building: "Laundry in building", none: "No laundry" };
export const PARKING_LABEL: Record<Parking, string> = { garage: "Garage", lot: "Parking lot", street: "Street parking", none: "No parking" };

const n = (v: number | null | undefined) => (v == null || !Number.isFinite(Number(v)) ? 0 : Number(v));
const r2 = (v: number) => Math.round(v * 100) / 100;

/** What it costs each month: rent, fees and pet rent. Null until there's a rent. */
export function monthly(l: Pick<AptListing, "rent" | "fees_month" | "pet_rent">) {
  if (l.rent == null) return null;
  return r2(n(l.rent) + n(l.fees_month) + n(l.pet_rent));
}

/** Cash to move in: first month, deposit and pet fee. */
export function moveIn(l: Pick<AptListing, "rent" | "fees_month" | "pet_rent" | "deposit" | "pet_fee">) {
  const m = monthly(l);
  if (m == null) return null;
  return r2(m + n(l.deposit) + n(l.pet_fee));
}

/** Over a full lease, what you'd pay in all (cash to move in, then the rest of the months). */
export function leaseTotal(l: AptListing) {
  const m = monthly(l);
  if (m == null) return null;
  const months = l.lease_months ?? 12;
  return r2(m * months + n(l.deposit) + n(l.pet_fee));
}

/** Where a listing misses what you need. Unknowns aren't misses; they're listed to ask about. */
export function checkNeeds(l: AptListing, s: AptSettings | null) {
  const misses: string[] = [];
  const ask: string[] = [];
  if (!s) return { misses, ask };
  const m = monthly(l);
  if (s.max_rent != null) {
    if (m == null) ask.push("rent");
    else if (m > n(s.max_rent)) misses.push(`$${Math.round(m - n(s.max_rent)).toLocaleString("en-US")} over budget`);
  }
  if (s.min_beds != null) {
    if (l.beds == null) ask.push("bedrooms");
    else if (n(l.beds) < n(s.min_beds)) misses.push(`${l.beds === 0 ? "Studio" : `${l.beds} bed`}, want ${s.min_beds}+`);
  }
  if (s.move_by) {
    if (!l.available_on) ask.push("move-in date");
    else if (l.available_on > s.move_by) misses.push("Not ready by your move date");
  }
  if (s.need_pets) {
    if (!l.pets) ask.push("pets");
    else if (l.pets === "no" || l.pets === "cats") misses.push(l.pets === "no" ? "No pets" : "Cats only");
  }
  if (s.need_laundry) {
    if (!l.laundry) ask.push("laundry");
    else if (l.laundry === "none") misses.push("No laundry");
  }
  if (s.need_parking) {
    if (!l.parking) ask.push("parking");
    else if (l.parking === "none") misses.push("No parking");
  }
  if (s.max_commute != null) {
    if (l.commute_min == null) ask.push("commute");
    else if (l.commute_min > n(s.max_commute)) misses.push(`${l.commute_min} min commute`);
  }
  return { misses, ask };
}

/** Each person's rating and pros and cons for one listing. */
export function takesFor(takes: AptTake[], listingId: string, userId: string) {
  const mine = takes.filter((t) => t.listing_id === listingId && t.user_id === userId);
  const theirs = takes.filter((t) => t.listing_id === listingId && t.user_id !== userId);
  const rating = (list: AptTake[]) => list.find((t) => t.kind === "rating")?.rating ?? null;
  const both = [rating(mine), rating(theirs)].filter((r): r is number => r != null);
  return {
    mine,
    theirs,
    myRating: rating(mine),
    theirRating: rating(theirs),
    avg: both.length ? Math.round((both.reduce((a, b) => a + b, 0) / both.length) * 10) / 10 : null,
    pros: takes.filter((t) => t.listing_id === listingId && t.kind === "pro"),
    cons: takes.filter((t) => t.listing_id === listingId && t.kind === "con"),
  };
}

export type SortBy = "rating" | "cost" | "newest";

export function sortListings(list: AptListing[], takes: AptTake[], userId: string, by: SortBy) {
  const avg = (l: AptListing) => takesFor(takes, l.id, userId).avg ?? -1;
  return [...list].sort((a, b) => {
    if (isOut(a.status) !== isOut(b.status)) return isOut(a.status) ? 1 : -1;
    if (by === "rating") return avg(b) - avg(a) || (monthly(a) ?? 1e9) - (monthly(b) ?? 1e9);
    if (by === "cost") return (monthly(a) ?? 1e9) - (monthly(b) ?? 1e9) || avg(b) - avg(a);
    return b.created_at.localeCompare(a.created_at);
  });
}

/**
 * Side by side: one row per fact, and which listing is best on it (lowest cost, most space, highest
 * rating, shortest commute). Ties have no winner.
 */
export function compareRows(list: AptListing[], takes: AptTake[], userId: string) {
  const best = (vals: (number | null)[], low: boolean) => {
    const known = vals.filter((v): v is number => v != null);
    if (known.length < 2) return null;
    const target = low ? Math.min(...known) : Math.max(...known);
    const hits = vals.filter((v) => v === target).length;
    return hits === 1 ? vals.indexOf(target) : null;
  };
  const money = (v: number | null) => (v == null ? "—" : `$${v.toLocaleString("en-US", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`);
  const row = (label: string, vals: (number | null)[], fmt: (v: number | null) => string, low: boolean | null) => ({
    label,
    cells: vals.map(fmt),
    best: low == null ? null : best(vals, low),
  });
  const t = list.map((l) => takesFor(takes, l.id, userId));
  return [
    row("Each month", list.map(monthly), money, true),
    row("To move in", list.map(moveIn), money, true),
    row("Bedrooms", list.map((l) => l.beds), (v) => (v == null ? "—" : v === 0 ? "Studio" : String(v)), false),
    row("Baths", list.map((l) => l.baths), (v) => (v == null ? "—" : String(v)), false),
    row("Square feet", list.map((l) => l.sqft), (v) => (v == null ? "—" : v.toLocaleString("en-US")), false),
    row("Per sq ft", list.map((l) => (monthly(l) != null && l.sqft ? r2(monthly(l)! / l.sqft) : null)), money, true),
    row("Commute", list.map((l) => l.commute_min), (v) => (v == null ? "—" : `${v} min`), true),
    row("Rating", t.map((x) => x.avg), (v) => (v == null ? "—" : `${v} ★`), false),
    row("Pros", t.map((x) => x.pros.length), (v) => String(v ?? 0), false),
    row("Cons", t.map((x) => x.cons.length), (v) => String(v ?? 0), true),
  ];
}

export const parseMoney = (s: string) => {
  const v = Number(s.replace(/[$,\s]/g, ""));
  return s.trim() === "" || !Number.isFinite(v) ? null : Math.round(v * 100) / 100;
};
export const parseNum = (s: string) => {
  const v = Number(s.replace(/[,\s]/g, ""));
  return s.trim() === "" || !Number.isFinite(v) ? null : v;
};
export const dollars = (v: number | null) =>
  v == null ? "—" : `$${v.toLocaleString("en-US", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
