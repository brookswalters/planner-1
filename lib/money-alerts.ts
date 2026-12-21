// Money: charges worth a second look, and how fresh your Rocket Money import is. Pure functions, no network.
// Money data never goes to Claude; none of this does either.
import { addDaysISO, NOT_SPENDING, num, type Txn } from "./money";
import { merchantKey } from "./money-merchants";

export type AlertKind = "higher" | "double" | "new";
export type ChargeAlert = { txn: Txn; kind: AlertKind; usual?: number; other?: Txn };

/** How far back alerts look (older charges are past checking). */
export const ALERT_DAYS = 45;
/** A first charge at a merchant this big gets a look. */
export const BIG_NEW = 100;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
/** Person-to-person apps: every payment is a different amount to a different person, so they never look "off". */
const P2P = /^(venmo|paypal|zelle|cash app|square cash|sq cash|apple cash|cashapp)\b/;

const dayGap = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;

/**
 * Recent spending that looks off:
 * - double: the same amount at the same merchant on the same day (the later one is flagged)
 * - higher: at least 3 earlier charges there, and this one is over twice the usual, $20 more, and
 *   well above the most you've ever paid there
 * Venmo, PayPal, Zelle and other person-to-person apps are skipped.
 * - new: the first charge at a merchant, $100 or more, once there are 2 months of history to know it's new
 * Charges you said look right are left out.
 */
export function findAlerts(txns: Txn[], today: string, days = ALERT_DAYS): ChargeAlert[] {
  const spend = txns.filter((t) => num(t.amount) < 0 && !NOT_SPENDING.has(t.category));
  if (!spend.length) return [];
  const oldest = spend.reduce((m, t) => (t.posted_on < m ? t.posted_on : m), spend[0].posted_on);
  const from = addDaysISO(today, -days);
  const groups = new Map<string, Txn[]>();
  for (const t of spend) {
    const k = merchantKey(t.description) || t.description.toLowerCase();
    if (P2P.test(k)) continue;
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  const order = (a: Txn, b: Txn) => a.posted_on.localeCompare(b.posted_on) || (a.created_at ?? "").localeCompare(b.created_at ?? "") || (a.id ?? "").localeCompare(b.id ?? "");
  const out: ChargeAlert[] = [];
  for (const list of groups.values()) {
    list.sort(order);
    list.forEach((t, i) => {
      if (t.posted_on < from || t.posted_on > today || t.alert_ok) return;
      const amt = -num(t.amount);
      const before = list.slice(0, i);
      const twin = before.find((o) => Math.abs(num(o.amount) - num(t.amount)) < 0.005 && o.posted_on === t.posted_on);
      if (twin && amt >= 5) {
        out.push({ txn: t, kind: "double", other: twin });
        return;
      }
      const prior = before.filter((o) => o.posted_on < t.posted_on).map((o) => -num(o.amount));
      if (prior.length >= 3) {
        const usual = Math.round(median(prior) * 100) / 100;
        if (amt >= 15 && amt > 2 * usual && amt >= usual + 20 && amt > 1.5 * Math.max(...prior)) out.push({ txn: t, kind: "higher", usual });
        return;
      }
      if (!before.length && amt >= BIG_NEW && dayGap(oldest, t.posted_on) >= 60) out.push({ txn: t, kind: "new" });
    });
  }
  return out.sort((a, b) => b.txn.posted_on.localeCompare(a.txn.posted_on));
}

/**
 * Stored flags that need changing so they match `findAlerts` (Today counts the stored ones).
 * Only charges in the alert window are touched. Returns { kind or null: ids }.
 */
export function alertUpdates(txns: Txn[], alerts: ChargeAlert[], today: string, days = ALERT_DAYS) {
  const want = new Map(alerts.map((a) => [a.txn.id, a.kind]));
  const from = addDaysISO(today, -days);
  const out = new Map<AlertKind | null, string[]>();
  for (const t of txns) {
    if (!t.id || t.posted_on < from || t.alert_ok) continue;
    const w = want.get(t.id) ?? null;
    if ((t.alert ?? null) === w) continue;
    out.set(w, [...(out.get(w) ?? []), t.id]);
  }
  return out;
}

const IMPORTED = new Set(["csv", "rocket", "import"]);

/** When you last imported, and the newest charge it brought in. Null when nothing's been imported. */
export function lastImport(txns: Txn[]) {
  let at: string | null = null;
  let through: string | null = null;
  for (const t of txns) {
    if (!IMPORTED.has(t.source ?? "")) continue;
    const c = (t.created_at ?? "").slice(0, 10);
    if (c && (!at || c > at)) at = c;
    if (!through || t.posted_on > through) through = t.posted_on;
  }
  return at ? { at, through: through! } : null;
}

/** Days since the last import (0 = today). */
export const daysSince = (date: string, today: string) => Math.max(0, Math.round((Date.parse(today) - Date.parse(date)) / 864e5));

/** A week without an import is stale. */
export const STALE_DAYS = 7;

/** Should the weekly push go out? Stale, reminders on, and not nudged in the last week. */
export function shouldNudgeImport(s: { import_remind?: boolean | null; import_nudged_on?: string | null }, lastAt: string | null, today: string) {
  if (s.import_remind === false || !lastAt) return false;
  if (daysSince(lastAt, today) < STALE_DAYS) return false;
  return !s.import_nudged_on || daysSince(s.import_nudged_on, today) >= STALE_DAYS;
}

export function alertReason(a: ChargeAlert, money: (n: number) => string) {
  if (a.kind === "double") return "Same amount the same day. Charged twice?";
  if (a.kind === "higher") return `Usually about ${money(a.usual!)} here`;
  return "First charge from this merchant";
}

export type FreshItem = { id: "import" | "checking" | "accounts"; label: string; detail: string; stale: boolean };

/**
 * "Up to date?": your last Rocket Money import (remembered on each import; worked out from the
 * transactions before that), the checking balance, and the other balances. Stale after a week
 * (balances on cards and loans: a month).
 */
export function freshness(
  s: { last_import_at?: string | null; last_import_rows?: number | null; last_import_through?: string | null } | null,
  txns: Txn[],
  checking: { as_of: string | null } | null,
  others: { as_of: string | null; balance: number }[],
  today: string,
  short: (d: string) => string,
): FreshItem[] {
  const ago = (d: string) => {
    const n = daysSince(d, today);
    return n === 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`;
  };
  const out: FreshItem[] = [];
  const derived = lastImport(txns);
  const at = s?.last_import_at ? s.last_import_at.slice(0, 10) : derived?.at;
  const through = s?.last_import_through ?? derived?.through;
  if (at) {
    const rows = s?.last_import_at && s.last_import_rows != null ? `, ${s.last_import_rows} new` : "";
    out.push({ id: "import", label: "Rocket Money import", detail: `${ago(at)}${rows}${through ? ` · through ${short(through)}` : ""}`, stale: daysSince(at, today) >= STALE_DAYS });
  } else out.push({ id: "import", label: "Rocket Money import", detail: "none yet", stale: true });
  if (checking?.as_of) out.push({ id: "checking", label: "Checking balance", detail: `updated ${ago(checking.as_of)}`, stale: daysSince(checking.as_of, today) >= STALE_DAYS });
  const dated = others.filter((a) => a.as_of).map((a) => a.as_of!) as string[];
  if (dated.length) {
    const oldest = dated.reduce((m, d) => (d < m ? d : m));
    out.push({ id: "accounts", label: "Card and loan balances", detail: `oldest updated ${ago(oldest)}`, stale: daysSince(oldest, today) >= 30 });
  }
  return out;
}
