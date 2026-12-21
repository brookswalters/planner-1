// Claude usage: token counts per call and an estimated cost (pure; no prompts or replies are kept).

export type UsageRow = {
  at: string;
  feature: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
};

/** What a call is for, shown on the Settings card. */
export const FEATURES = {
  brain_dump: "Brain dump",
  calendar_shot: "Calendar screenshot",
  gym_shot: "Gym screenshot",
  car_receipt: "Car receipt",
  card_statement: "Card statement",
  sports_shot: "Sports screenshot",
  meals: "Meals",
  house: "House",
  play: "Play",
  work: "Work",
  review: "Weekly review",
} as const;
export type Feature = keyof typeof FEATURES;
export const featureLabel = (f: string) => (FEATURES as Record<string, string>)[f] ?? f;

/** US dollars per million tokens: [input, output]. Cache reads and writes are priced off input. */
const PRICES: [RegExp, number, number][] = [
  [/^claude-opus-5-5/, 4, 20],
  [/^claude-opus-5\b/, 5, 25],
  [/^claude-opus-4-[5-8]/, 5, 25],
  [/^claude-sonnet-5-5/, 2, 10],
  [/^claude-sonnet-5\b/, 2, 10],
  [/^claude-sonnet-4/, 3, 15],
  [/^claude-haiku-5-5/, 0.1, 0.5],
  [/^claude-haiku-4-5/, 1, 5],
  [/^claude-(fable|mythos)-5-2/, 8, 40],
  [/^claude-(fable|mythos)-5/, 10, 50],
];

export function priceOf(model: string): { input: number; output: number } | null {
  const p = PRICES.find(([re]) => re.test(model));
  return p ? { input: p[1], output: p[2] } : null;
}

/** Estimated cost of one call in dollars; null when the model isn't in the price list. */
export function costOf(r: Pick<UsageRow, "model" | "input_tokens" | "output_tokens" | "cache_read_tokens" | "cache_write_tokens">) {
  const p = priceOf(r.model);
  if (!p) return null;
  const inCost = r.input_tokens * p.input + r.cache_read_tokens * p.input * 0.1 + r.cache_write_tokens * p.input * 1.25;
  return (inCost + r.output_tokens * p.output) / 1_000_000;
}

type Tot = { calls: number; input: number; output: number; cost: number; unpriced: number };
const empty = (): Tot => ({ calls: 0, input: 0, output: 0, cost: 0, unpriced: 0 });
function add(t: Tot, r: UsageRow) {
  t.calls++;
  t.input += r.input_tokens + r.cache_read_tokens + r.cache_write_tokens;
  t.output += r.output_tokens;
  const c = costOf(r);
  if (c == null) t.unpriced++;
  else t.cost += c;
}

/** Day and month totals, by feature for the month, and the last 14 days. `dayOf` turns a timestamp into YYYY-MM-DD in your time zone. */
export function summarize(rows: UsageRow[], today: string, dayOf: (iso: string) => string) {
  const month = today.slice(0, 7);
  const tToday = empty();
  const tMonth = empty();
  const byFeature = new Map<string, Tot>();
  const byDay = new Map<string, number>();
  for (const r of rows) {
    const d = dayOf(r.at);
    if (d === today) add(tToday, r);
    if (d.startsWith(month)) {
      add(tMonth, r);
      const f = byFeature.get(r.feature) ?? empty();
      add(f, r);
      byFeature.set(r.feature, f);
    }
    byDay.set(d, (byDay.get(d) ?? 0) + (costOf(r) ?? 0));
  }
  const days: { day: string; cost: number }[] = [];
  const base = Date.parse(today + "T12:00:00Z");
  for (let i = 13; i >= 0; i--) {
    const day = new Date(base - i * 864e5).toISOString().slice(0, 10);
    days.push({ day, cost: byDay.get(day) ?? 0 });
  }
  return {
    today: tToday,
    month: tMonth,
    features: [...byFeature.entries()].map(([feature, t]) => ({ feature, label: featureLabel(feature), ...t })).sort((a, b) => b.cost - a.cost || b.calls - a.calls),
    days,
  };
}

/** "1.2M", "34K", "980". */
export function tokens(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 100_000 ? 0 : 1).replace(/\.0$/, "")}K`;
  return String(n);
}

/** "$0.42", "<$0.01", "$12". */
export function dollars(n: number) {
  if (n === 0) return "$0";
  if (n < 0.01) return "<$0.01";
  return n >= 10 ? `$${n.toFixed(0)}` : `$${n.toFixed(2)}`;
}
