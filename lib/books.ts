// What's in each app: balance updates over time, plus the picks logged at that app.
// Pure functions; Picks page only, never sent to Claude.
import { isBonus, pickNet, type PickRow } from "@/lib/sports";

export type BalanceRow = { id: string; book: string; balance: number; bonus?: number | null; as_of: string; created_at: string | null };
export type MoveRow = { id: string; book: string; kind: "deposit" | "withdraw"; amount: number; on_date: string; note: string | null; created_at: string | null };
export type BookRow = {
  id: string;
  name: string;
  url: string | null;
  hidden: boolean;
  /** Runs a tab: the balance can go below $0, and you square up on settle_dow once up or down settle_at. */
  tab?: boolean;
  settle_dow?: number | null;
  settle_at?: number | null;
  free_play_pct?: number | null;
  credit_limit?: number | null;
};

/** Money moved into a book (deposits minus withdrawals) after one date, up to and including another. */
export const movedBetween = (moves: MoveRow[], after: string, upTo: string) =>
  r2(moves.filter((m) => m.on_date > after && m.on_date <= upTo).reduce((s, m) => s + (m.kind === "deposit" ? m.amount : -m.amount), 0));

/** A link you can open: https only. */
export function safeUrl(u: string | null | undefined) {
  const t = (u ?? "").trim();
  if (!t) return null;
  const withScheme = /^[a-z]+:/i.test(t) ? t : `https://${t}`;
  try {
    const x = new URL(withScheme);
    return x.protocol === "https:" && x.hostname.includes(".") ? x.toString() : null;
  } catch {
    return null;
  }
}

const r2 = (n: number) => Math.round(n * 100) / 100;
/** Book names match ignoring case and spaces at the ends ("demo book" = "Demo Book "). */
export const bookKey = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
export const sameBook = (a: string | null | undefined, b: string | null | undefined) => !!bookKey(a) && bookKey(a) === bookKey(b);

/** A pick logged after a balance update (same-day picks made before it are already in that balance). */
const after = (p: PickRow & { created_at?: string | null }, b: BalanceRow) => p.placed_on > b.as_of || !p.created_at || !b.created_at || p.created_at > b.created_at;

/** Newest first: later date, then later entry on the same day. */
const newestFirst = (a: BalanceRow, b: BalanceRow) => b.as_of.localeCompare(a.as_of) || (b.created_at ?? "").localeCompare(a.created_at ?? "");

export type BookView = {
  book: string;
  balance: number | null;
  asOf: string | null;
  /** Change from the update before the latest one. */
  change: number | null;
  /** Of that change, money you moved in (deposits minus withdrawals) vs what betting did. */
  moved: number;
  result: number | null;
  /** Bonus funds inside the latest balance (null when you didn't say). */
  bonus: number | null;
  deposited: number;
  withdrawn: number;
  url: string | null;
  hidden: boolean;
  tab: boolean;
  settleDow: number | null;
  settleAt: number | null;
  freePlayPct: number | null;
  /** How much a tab lets you bet (its credit limit); not your money. */
  creditLimit: number | null;
  /** Tab: free play left (latest bonus minus free-play stakes placed since). */
  freePlay: number | null;
  open: number;
  out: number;
  /** Settled picks at this book logged after the latest balance update: not in that balance yet. */
  sinceUpdate: number;
  count: number;
};

/** Every app you've logged a balance or a pick at, with its latest balance. Biggest balance first; picks-only apps last. */
export function bookViews(balances: BalanceRow[], picks: PickRow[], moves: MoveRow[] = [], books: BookRow[] = []): BookView[] {
  const names = new Map<string, string>();
  for (const b of [...balances].sort(newestFirst)) if (!names.has(bookKey(b.book))) names.set(bookKey(b.book), b.book.trim());
  for (const b of books) names.set(bookKey(b.name), b.name.trim());
  for (const m of moves) if (!names.has(bookKey(m.book))) names.set(bookKey(m.book), m.book.trim());
  for (const p of picks) if (bookKey(p.book) && !names.has(bookKey(p.book))) names.set(bookKey(p.book), p.book!.trim());
  const out: BookView[] = [];
  for (const [k, book] of names) {
    const rows = balances.filter((b) => bookKey(b.book) === k).sort(newestFirst);
    const mine = picks.filter((p) => bookKey(p.book) === k);
    const open = mine.filter((p) => p.result === "pending");
    const latest = rows[0];
    const mv = moves.filter((m) => bookKey(m.book) === k);
    const info = books.find((b) => bookKey(b.name) === k);
    const change = rows[1] ? r2(latest.balance - rows[1].balance) : null;
    const moved = rows[1] ? movedBetween(mv, rows[1].as_of, latest.as_of) : 0;
    out.push({
      book,
      balance: latest ? latest.balance : null,
      asOf: latest?.as_of ?? null,
      change,
      moved,
      result: change == null ? null : r2(change - moved),
      bonus: latest?.bonus ?? null,
      deposited: r2(mv.filter((m) => m.kind === "deposit").reduce((s, m) => s + m.amount, 0)),
      withdrawn: r2(mv.filter((m) => m.kind === "withdraw").reduce((s, m) => s + m.amount, 0)),
      url: safeUrl(info?.url),
      hidden: info?.hidden ?? false,
      tab: !!info?.tab,
      settleDow: info?.settle_dow ?? null,
      settleAt: info?.settle_at == null ? null : Number(info.settle_at),
      freePlayPct: info?.free_play_pct == null ? null : Number(info.free_play_pct),
      creditLimit: info?.credit_limit == null ? null : Number(info.credit_limit),
      freePlay:
        latest?.bonus == null
          ? null
          : r2(Math.max(0, latest.bonus - mine.filter((p) => p.funding === "bonus" && p.placed_on >= latest.as_of && after(p, latest)).reduce((s, p) => s + p.stake, 0))),
      open: open.length,
      out: r2(open.filter((p) => !isBonus(p.funding)).reduce((s, p) => s + p.stake, 0)),
      sinceUpdate: latest ? r2(mine.filter((p) => p.result !== "pending" && p.placed_on >= latest.as_of && after(p, latest)).reduce((s, p) => s + pickNet(p), 0)) : 0,
      count: mine.length,
    });
  }
  return out.sort((a, b) => (b.balance ?? -1) - (a.balance ?? -1) || a.book.localeCompare(b.book));
}

/** Total across apps: each app's latest balance. Null with no balances. A tab isn't money sitting in an app, so it's left out. */
export function totalInBooks(views: BookView[]) {
  const withBal = views.filter((v) => v.balance != null && !v.tab);
  return withBal.length ? r2(withBal.reduce((s, v) => s + v.balance!, 0)) : null;
}

/**
 * Balance over time: one point per date with an update. For one app, its balance that day;
 * for all apps, the sum of each app's latest balance as of that day, starting once every app has one
 * (so adding an app doesn't look like money won).
 */
export function balanceSeries(balances: BalanceRow[], book?: string | null) {
  const rows = (book ? balances.filter((b) => sameBook(b.book, book)) : balances).slice().sort((a, b) => -newestFirst(a, b));
  const apps = new Set(rows.map((r) => bookKey(r.book))).size;
  const latest = new Map<string, number>();
  const out: { date: string; value: number }[] = [];
  for (const r of rows) {
    latest.set(bookKey(r.book), r.balance);
    if (latest.size < apps) continue;
    const value = r2([...latest.values()].reduce((s, v) => s + v, 0));
    if (out.length && out[out.length - 1].date === r.as_of) out[out.length - 1].value = value;
    else out.push({ date: r.as_of, value });
  }
  return out;
}

/** Bet sizes off a balance: 1, 2 and 3 units at pct% a unit, to the dollar under $100 a unit. */
export function sizesFrom(balance: number, pct: number) {
  const unit = balance * (pct / 100);
  const round = (x: number) => (unit < 100 ? Math.round(x) : Math.round(x / 5) * 5);
  return { unit: r2(unit), sizes: [1, 2, 3].map((u) => round(unit * u)) };
}

/** One line per event at a book, newest first: balance updates and money moved. */
export type Entry = { kind: "balance"; row: BalanceRow } | { kind: "move"; row: MoveRow };
export function bookTimeline(balances: BalanceRow[], moves: MoveRow[], book: string): Entry[] {
  const out: (Entry & { d: string; c: string })[] = [
    ...balances.filter((b) => sameBook(b.book, book)).map((row) => ({ kind: "balance" as const, row, d: row.as_of, c: row.created_at ?? "" })),
    ...moves.filter((m) => sameBook(m.book, book)).map((row) => ({ kind: "move" as const, row, d: row.on_date, c: row.created_at ?? "" })),
  ];
  return out.sort((a, b) => b.d.localeCompare(a.d) || b.c.localeCompare(a.c)).map(({ kind, row }) => ({ kind, row }) as Entry);
}

/** Net and record per book, for Stats. Picks without a book count as "No book". */
export function byBook(picks: PickRow[]) {
  const m = new Map<string, { book: string; net: number; won: number; lost: number; count: number }>();
  for (const p of picks) {
    if (p.result === "pending") continue;
    const k = bookKey(p.book) || "~";
    const x = m.get(k) ?? { book: p.book?.trim() || "No book", net: 0, won: 0, lost: 0, count: 0 };
    x.net = r2(x.net + pickNet(p));
    x.count++;
    if (p.result === "won") x.won++;
    if (p.result === "lost") x.lost++;
    m.set(k, x);
  }
  return [...m.values()].sort((a, b) => b.net - a.net);
}

// ---- Tabs: books where you square up instead of depositing first ----

export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** The next date (today included) that falls on a weekday (0 = Sunday). */
export function nextDow(today: string, dow: number) {
  const d = new Date(`${today}T12:00:00Z`);
  const add = (dow - d.getUTCDay() + 7) % 7;
  d.setUTCDate(d.getUTCDate() + add);
  return d.toISOString().slice(0, 10);
}

export type TabStatus = {
  /** Latest balance plus picks settled since: about where the tab stands now. */
  now: number;
  /** With a limit: what you can still bet (limit, plus or minus where you stand, less open bets). Not your money. */
  left: number | null;
  day: string;
  isToday: boolean;
  /** pay: you pay in; collect: they pay you; carry: under the amount, it rolls to the next week. */
  action: "pay" | "collect" | "carry";
  amount: number;
  threshold: number;
};

/** Where a tab stands and what happens on the next square-up day. Tuesday and $0 when not set. */
export function tabStatus(v: Pick<BookView, "balance" | "sinceUpdate" | "settleDow" | "settleAt"> & Partial<Pick<BookView, "creditLimit" | "out">>, today: string): TabStatus {
  const now = r2((v.balance ?? 0) + v.sinceUpdate);
  const day = nextDow(today, v.settleDow ?? 2);
  const threshold = v.settleAt ?? 0;
  const action = now < 0 && -now >= threshold ? "pay" : now > 0 && now >= threshold ? "collect" : "carry";
  const left = v.creditLimit == null ? null : r2(v.creditLimit + now - (v.out ?? 0));
  return { now, left, day, isToday: day === today, action, amount: r2(Math.abs(now)), threshold };
}

/** Tabs together: what you owe and what you're owed, as of now. */
export function tabTotals(views: BookView[], today: string) {
  const tabs = views.filter((v) => v.tab && !v.hidden).map((v) => tabStatus(v, today).now);
  return { count: tabs.length, owe: r2(-tabs.filter((x) => x < 0).reduce((s, x) => s + x, 0)), owed: r2(tabs.filter((x) => x > 0).reduce((s, x) => s + x, 0)) };
}

