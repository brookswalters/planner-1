// A year of picks in one view (pure): record, net, best and worst months, by sport, kind and app, biggest
// hits and misses, streaks. Owner-only; shown on the Sports page only, never sent to Claude.
import { num } from "./money";
import { oddsBand } from "./rollover";
import { isBonus, pickNet, pickStats, type PickKind, type PickRow } from "./sports";

const r2 = (n: number) => Math.round(n * 100) / 100;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function group(list: PickRow[], key: (p: PickRow) => string) {
  const m = new Map<string, { count: number; won: number; lost: number; net: number }>();
  for (const p of list) {
    const k = key(p);
    const x = m.get(k) ?? { count: 0, won: 0, lost: 0, net: 0 };
    m.set(k, { count: x.count + 1, won: x.won + (p.result === "won" ? 1 : 0), lost: x.lost + (p.result === "lost" ? 1 : 0), net: r2(x.net + pickNet(p)) });
  }
  return [...m.entries()].map(([name, x]) => ({ name, ...x })).sort((a, b) => b.count - a.count || b.net - a.net);
}

export function pickYear(picks: PickRow[], year: number) {
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  const stats = pickStats(picks, from, to);
  const prev = pickStats(picks, `${year - 1}-01-01`, `${year - 1}-12-31`);
  const settled = picks
    .filter((p) => p.placed_on >= from && p.placed_on <= to && p.result !== "pending")
    .sort((a, b) => (a.event_at ?? a.placed_on).localeCompare(b.event_at ?? b.placed_on));
  if (!settled.length) return null;

  const months = MONTHS.map((label, i) => {
    const ym = `${year}-${String(i + 1).padStart(2, "0")}`;
    const list = settled.filter((p) => p.placed_on.startsWith(ym));
    return { label, count: list.length, net: r2(list.reduce((s, p) => s + pickNet(p), 0)) };
  });
  const active = months.filter((m) => m.count);
  const bestMonth = active.reduce((a, b) => (b.net > a.net ? b : a));
  const worstMonth = active.reduce((a, b) => (b.net < a.net ? b : a));

  let run = 0;
  let lrun = 0;
  let winStreak = 0;
  let loseStreak = 0;
  for (const p of settled) {
    if (p.result === "won") {
      run++;
      lrun = 0;
    } else if (p.result === "lost") {
      lrun++;
      run = 0;
    }
    winStreak = Math.max(winStreak, run);
    loseStreak = Math.max(loseStreak, lrun);
  }
  const byNet = [...settled].sort((a, b) => pickNet(b) - pickNet(a));
  const kindLabel: Record<PickKind, string> = { straight: "Straight", parlay: "Parlays", prop: "Props", future: "Futures", pickem: "Pick'em", other: "Other" };
  const cashStakes = settled.filter((p) => !isBonus(p.funding)).map((p) => num(p.stake));

  return {
    stats,
    prevNet: prev.count ? prev.net : null,
    months,
    bestMonth: bestMonth.net > 0 ? bestMonth : null,
    worstMonth: worstMonth.net < 0 ? worstMonth : null,
    bySport: group(settled, (p) => p.sport || "Other"),
    byKind: group(settled, (p) => kindLabel[p.kind] ?? "Other"),
    // Your own cash only: free-bet wins would flatter the long shots.
    byOdds: group(
      settled.filter((p) => !isBonus(p.funding)),
      (p) => oddsBand(p.odds),
    ),
    byApp: group(
      settled.filter((p) => p.book?.trim()),
      (p) => p.book!.trim(),
    ),
    bestHit: pickNet(byNet[0]) > 0 ? byNet[0] : null,
    worstMiss: pickNet(byNet[byNet.length - 1]) < 0 ? byNet[byNet.length - 1] : null,
    winStreak,
    loseStreak,
    avgStake: cashStakes.length ? r2(cashStakes.reduce((s, x) => s + x, 0) / cashStakes.length) : null,
  };
}

/** Years with any picks, newest first. */
export const pickYears = (picks: PickRow[]) => [...new Set(picks.map((p) => Number(p.placed_on.slice(0, 4))))].sort((a, b) => b - a);
