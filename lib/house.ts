// House hunting: checklist, listings and the numbers (all worked out here, never sent anywhere).

export type Stage = "ready" | "shop" | "offer" | "close";
export const STAGES: { id: Stage; label: string }[] = [
  { id: "ready", label: "Get ready" },
  { id: "shop", label: "Shop" },
  { id: "offer", label: "Offer" },
  { id: "close", label: "Close" },
];

export const STARTER_STEPS: Record<Stage, string[]> = {
  ready: [
    "Check my credit score",
    "Pick a monthly payment I'm comfortable with",
    "Get pre-approved",
    "Save the down payment and closing costs",
    "Find a real estate agent",
  ],
  shop: [
    "Write must-haves vs nice-to-haves",
    "Tour homes",
    "Check the commute and the neighborhood",
    "Ask about utilities and the age of the roof, furnace and water heater",
  ],
  offer: ["Make an offer", "Schedule the inspection", "Lock the interest rate", "Appraisal", "Get homeowners insurance"],
  close: [
    "Final walkthrough",
    "Wire the down payment (call to confirm, never trust emailed wiring changes)",
    "Closing day",
    "Set up utilities, internet and change of address",
  ],
};

export type ListingStatus = "watching" | "tour" | "toured" | "offer" | "passed" | "gone" | "bought";
export const STATUS_LABEL: Record<ListingStatus, string> = {
  watching: "Watching",
  tour: "Tour set",
  toured: "Toured",
  offer: "Offer in",
  passed: "Passed",
  gone: "Sold / gone",
  bought: "Bought 🎉",
};
export const ACTIVE: ListingStatus[] = ["watching", "tour", "toured", "offer"];

export type HouseSettings = {
  user_id: string;
  max_price: number | null;
  max_monthly: number | null;
  down_payment: number | null;
  saved: number | null;
  money_goal_id: string | null;
  rate: number;
  term_years: number;
  tax_rate: number;
  insurance_month: number;
  pmi_rate: number;
  closing_pct: number;
  set_up_at: string | null;
};
export type Step = {
  id: string;
  stage: Stage;
  title: string;
  note: string | null;
  due_on: string | null;
  done: boolean;
  done_at: string | null;
  sort: number;
};
export type Listing = {
  id: string;
  address: string;
  url: string | null;
  price: number | null;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  year_built: number | null;
  hoa_month: number | null;
  tax_year: number | null;
  status: ListingStatus;
  rating: number | null;
  pros: string | null;
  cons: string | null;
  notes: string | null;
  tour_at: string | null;
  task_id: string | null;
  created_at: string;
  updated_at: string;
};
export type PricePoint = { listing_id: string; price: number; seen_on: string };

export type Assumptions = Pick<
  HouseSettings,
  "down_payment" | "rate" | "term_years" | "tax_rate" | "insurance_month" | "pmi_rate" | "closing_pct"
>;
export const DEFAULTS: Assumptions = {
  down_payment: null,
  rate: 6.5,
  term_years: 30,
  tax_rate: 1.8,
  insurance_month: 125,
  pmi_rate: 0.6,
  closing_pct: 3,
};

const round = (n: number) => Math.round(n);

/** Principal and interest on a fixed-rate loan, per month. */
export function principalAndInterest(loan: number, ratePct: number, years: number) {
  if (loan <= 0) return 0;
  const n = years * 12;
  const r = ratePct / 100 / 12;
  return r === 0 ? loan / n : (loan * r) / (1 - Math.pow(1 + r, -n));
}

/**
 * What a home costs a month: mortgage, property tax, insurance, PMI (under 20% down) and HOA.
 * Down payment is the planned amount (capped at the price), or 10% when none is set.
 */
export function monthlyCost(price: number, a: Assumptions, l: Partial<Pick<Listing, "hoa_month" | "tax_year">> = {}) {
  const down = Math.min(price, a.down_payment ?? price * 0.1);
  const loan = Math.max(0, price - down);
  const pi = principalAndInterest(loan, Number(a.rate), Number(a.term_years));
  const tax = l.tax_year ? Number(l.tax_year) / 12 : (price * Number(a.tax_rate)) / 100 / 12;
  const insurance = Number(a.insurance_month);
  const pmi = price > 0 && down / price < 0.2 ? (loan * Number(a.pmi_rate)) / 100 / 12 : 0;
  const hoa = Number(l.hoa_month ?? 0);
  return {
    down: round(down),
    downPct: price > 0 ? Math.round((down / price) * 1000) / 10 : 0,
    loan: round(loan),
    pi: round(pi),
    tax: round(tax),
    insurance: round(insurance),
    pmi: round(pmi),
    hoa: round(hoa),
    total: round(pi + tax + insurance + pmi + hoa),
    cashToClose: round(down + (price * Number(a.closing_pct)) / 100),
    assumedDown: a.down_payment == null,
  };
}

/** The highest price whose monthly cost (no HOA) fits a monthly budget, to the nearest $1,000. */
export function maxPriceFor(monthly: number, a: Assumptions) {
  if (!(monthly > 0)) return 0;
  let lo = 0;
  let hi = 20_000_000;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (monthlyCost(mid, a).total <= monthly) lo = mid;
    else hi = mid;
  }
  return Math.floor(lo / 1000) * 1000;
}

export const perSqft = (l: Pick<Listing, "price" | "sqft">) => (l.price && l.sqft ? Math.round(Number(l.price) / l.sqft) : null);

/** Price history for one listing: the latest change and the change since first seen. */
export function priceChange(points: PricePoint[]) {
  const s = [...points].sort((a, b) => a.seen_on.localeCompare(b.seen_on));
  if (s.length < 2) return null;
  const first = s[0];
  const last = s[s.length - 1];
  const prev = s[s.length - 2];
  return {
    last: Number(last.price) - Number(prev.price),
    lastOn: last.seen_on,
    total: Number(last.price) - Number(first.price),
    since: first.seen_on,
    points: s,
  };
}

/** Down payment progress toward the planned amount. */
export function downProgress(saved: number | null, target: number | null) {
  if (!target || target <= 0) return null;
  const have = Math.max(0, saved ?? 0);
  return { have, target, pct: Math.min(100, Math.round((have / target) * 100)), left: Math.max(0, target - have) };
}

/** "$349,900", "349.9k", "$1.2M" → a number; blank → null; nonsense → undefined. */
export function parseAmount(s: string): number | null | undefined {
  const t = s
    .trim()
    .toLowerCase()
    .replace(/[$,\s]/g, "");
  if (!t) return null;
  const m = t.match(/^(\d+(?:\.\d+)?)(k|m)?$/);
  if (!m) return undefined;
  const n = Number(m[1]) * (m[2] === "k" ? 1_000 : m[2] === "m" ? 1_000_000 : 1);
  return Number.isFinite(n) && n >= 0 && n < 100_000_000 ? Math.round(n * 100) / 100 : undefined;
}

export const usd = (n: number | null | undefined, cents = false) =>
  n == null
    ? "—"
    : `${n < 0 ? "−" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 })}`;

/** "$349,900" → "$350k"; "$1,250,000" → "$1.25M". */
export const short = (n: number) =>
  n >= 1_000_000
    ? `$${(n / 1_000_000).toFixed(n % 1_000_000 ? 2 : 0).replace(/\.?0+$/, "")}M`
    : n >= 1000
      ? `$${Math.round(n / 1000)}k`
      : `$${n}`;

/** Checklist progress per stage, and the stage you're in (the first with open steps). */
export function checklistProgress(steps: Step[]) {
  const by = STAGES.map((s) => {
    const list = steps.filter((x) => x.stage === s.id);
    return { ...s, done: list.filter((x) => x.done).length, total: list.length };
  });
  const current = by.find((s) => s.done < s.total)?.id ?? null;
  return { by, current, done: steps.filter((s) => s.done).length, total: steps.length };
}
