// Fantasy season wrap-up (pure): how a league's season went, from its weekly scores, plus player points,
// pickups and trades read from Sleeper. Owner-only; never sent to Claude.
import type { League, Week } from "./sports";

const r1 = (n: number) => Math.round(n * 10) / 10;

export type Game = { week: number; me: number; opp: number | null; opp_name: string | null; res: "W" | "L" | "T" | "?" };

export function games(weeks: Week[]): Game[] {
  return weeks
    .filter((w) => w.my_score != null)
    .sort((a, b) => a.week - b.week)
    .map((w) => {
      const me = Number(w.my_score);
      const opp = w.opp_score == null ? null : Number(w.opp_score);
      return { week: w.week, me, opp, opp_name: w.opp_name, res: opp == null ? "?" : me > opp ? "W" : me < opp ? "L" : "T" };
    });
}

/** Longest run of one result, and where it ended. */
function streak(gs: Game[], res: "W" | "L") {
  let best = { len: 0, to: 0 };
  let cur = 0;
  for (const g of gs) {
    cur = g.res === res ? cur + 1 : 0;
    if (cur > best.len) best = { len: cur, to: g.week };
  }
  return best.len ? { len: best.len, from: best.to - best.len + 1, to: best.to } : null;
}

export type WeekWrap = ReturnType<typeof weekWrap>;

/** Highlights from the weekly scores: works for every platform. */
export function weekWrap(weeks: Week[]) {
  const gs = games(weeks);
  if (!gs.length) return null;
  const played = gs.filter((g) => g.opp != null);
  const by = <T,>(xs: T[], f: (x: T) => number) => (xs.length ? xs.reduce((a, b) => (f(b) > f(a) ? b : a)) : null);
  const margin = (g: Game) => g.me - (g.opp ?? g.me);
  const wins = played.filter((g) => g.res === "W");
  const losses = played.filter((g) => g.res === "L");
  const h2h = new Map<string, { w: number; l: number; t: number }>();
  for (const g of played) {
    if (!g.opp_name) continue;
    const x = h2h.get(g.opp_name) ?? { w: 0, l: 0, t: 0 };
    if (g.res === "W") x.w++;
    else if (g.res === "L") x.l++;
    else x.t++;
    h2h.set(g.opp_name, x);
  }
  const avg = gs.reduce((s, g) => s + g.me, 0) / gs.length;
  return {
    games: gs,
    avg: r1(avg),
    best: by(gs, (g) => g.me)!,
    worst: by(gs, (g) => -g.me)!,
    bigWin: by(wins, margin),
    closeWin: by(wins, (g) => -margin(g)),
    closeLoss: by(losses, margin),
    /** A loss where you outscored your own average: the unlucky one. */
    unlucky: by(
      losses.filter((g) => g.me > avg),
      (g) => g.me,
    ),
    winStreak: streak(played, "W"),
    loseStreak: streak(played, "L"),
    h2h: [...h2h.entries()].map(([name, x]) => ({ name, ...x })).sort((a, b) => b.w + b.l + b.t - (a.w + a.l + a.t) || b.w - b.l - (a.w - a.l) || a.name.localeCompare(b.name)),
  };
}

/** The same league last season (by name and platform), to compare against. */
export function lastSeason(l: League, all: League[]) {
  const key = l.name.trim().toLowerCase();
  return all.find((x) => x.id !== l.id && x.platform === l.platform && x.season === l.season - 1 && x.name.trim().toLowerCase() === key) ?? null;
}

// ---- Sleeper players, pickups and trades ---------------------------------------------------------------

export type SMatchup = { roster_id: number; matchup_id?: number | null; starters?: (string | null)[] | null; starters_points?: number[] | null; players?: string[] | null; players_points?: Record<string, number> | null };
export type STx = { type: string; status: string; leg?: number; roster_ids?: number[]; adds?: Record<string, number> | null; drops?: Record<string, number> | null };
export type SPlayer = { first_name?: string; last_name?: string; full_name?: string; position?: string | null; team?: string | null };

export type PlayerLine = { id: string; name: string; pos: string | null; team: string | null; pts: number; starts: number };
export type Pickup = PlayerLine & { week: number; how: "waiver" | "free agent" };
export type TradeSide = { id: string; name: string; pos: string | null; pts: number };
export type Trade = { week: number; partner: string | null; got: TradeSide[]; gave: TradeSide[]; net: number };
export type SleeperWrap = { weeks: number; top: PlayerLine[]; pickups: Pickup[]; trades: Trade[]; bench: number; benchBest: { week: number; pts: number } | null };

const nameOf = (id: string, players: Record<string, SPlayer | undefined>) => {
  const p = players[id];
  if (!p) return /^[A-Z]{2,3}$/.test(id) ? `${id} defense` : `Player ${id}`;
  return p.full_name || [p.first_name, p.last_name].filter(Boolean).join(" ") || (p.position === "DEF" ? `${id} defense` : `Player ${id}`);
};

/**
 * Player points for your roster: points each player scored while in your starting lineup, from week `from` on.
 * byWeek maps week → that week's matchups (every roster).
 */
function starterPoints(byWeek: Map<number, SMatchup[]>, roster: number, from = 1) {
  const out = new Map<string, { pts: number; starts: number }>();
  for (const [wk, ms] of byWeek) {
    if (wk < from) continue;
    const m = ms.find((x) => x.roster_id === roster);
    (m?.starters ?? []).forEach((id, i) => {
      if (!id || id === "0") return;
      const p = m?.starters_points?.[i] ?? m?.players_points?.[id] ?? 0;
      const x = out.get(id) ?? { pts: 0, starts: 0 };
      out.set(id, { pts: x.pts + p, starts: x.starts + 1 });
    });
  }
  return out;
}

/** Everything the wrap-up shows from Sleeper. Player names come from `players` (Sleeper's player list). */
export function sleeperWrap(roster: number, byWeek: Map<number, SMatchup[]>, txs: STx[], players: Record<string, SPlayer | undefined>, rosterNames: Record<number, string> = {}): SleeperWrap {
  const line = (id: string, pts: number, starts: number): PlayerLine => ({ id, name: nameOf(id, players), pos: players[id]?.position ?? null, team: players[id]?.team ?? null, pts: r1(pts), starts });
  const all = starterPoints(byWeek, roster);
  const top = [...all.entries()]
    .map(([id, x]) => line(id, x.pts, x.starts))
    .sort((a, b) => b.pts - a.pts)
    .slice(0, 8);

  let bench = 0;
  let benchBest: { week: number; pts: number } | null = null;
  for (const [wk, ms] of byWeek) {
    const m = ms.find((x) => x.roster_id === roster);
    if (!m) continue;
    const starters = new Set((m.starters ?? []).filter(Boolean));
    const b = (m.players ?? []).filter((id) => !starters.has(id)).reduce((s, id) => s + (m.players_points?.[id] ?? 0), 0);
    bench += b;
    if (!benchBest || b > benchBest.pts) benchBest = { week: wk, pts: r1(b) };
  }

  const done = txs.filter((t) => t.status === "complete");
  const pickups: Pickup[] = [];
  for (const t of done) {
    if (t.type !== "waiver" && t.type !== "free_agent") continue;
    for (const [id, to] of Object.entries(t.adds ?? {})) {
      if (to !== roster) continue;
      const after = starterPoints(byWeek, roster, t.leg ?? 1).get(id);
      pickups.push({ ...line(id, after?.pts ?? 0, after?.starts ?? 0), week: t.leg ?? 1, how: t.type === "waiver" ? "waiver" : "free agent" });
    }
  }
  // The same player picked up twice keeps the earlier pickup only.
  const seen = new Set<string>();
  const uniq = pickups
    .sort((a, b) => a.week - b.week)
    .filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)))
    .filter((p) => p.pts > 0)
    .sort((a, b) => b.pts - a.pts)
    .slice(0, 6);

  const trades: Trade[] = [];
  for (const t of done) {
    if (t.type !== "trade" || !(t.roster_ids ?? []).includes(roster)) continue;
    const from = t.leg ?? 1;
    const mine = starterPoints(byWeek, roster, from);
    const got = Object.entries(t.adds ?? {})
      .filter(([, to]) => to === roster)
      .map(([id]) => ({ id, name: nameOf(id, players), pos: players[id]?.position ?? null, pts: r1(mine.get(id)?.pts ?? 0) }));
    const gave = Object.entries(t.drops ?? {})
      .filter(([, was]) => was === roster)
      .map(([id]) => {
        // Points for whoever got them, while starting.
        const to = (t.adds ?? {})[id];
        const theirs = to != null ? starterPoints(byWeek, to, from).get(id) : undefined;
        return { id, name: nameOf(id, players), pos: players[id]?.position ?? null, pts: r1(theirs?.pts ?? 0) };
      });
    const partnerId = (t.roster_ids ?? []).find((r) => r !== roster);
    trades.push({
      week: from,
      partner: partnerId != null ? (rosterNames[partnerId] ?? null) : null,
      got,
      gave,
      net: r1(got.reduce((s, x) => s + x.pts, 0) - gave.reduce((s, x) => s + x.pts, 0)),
    });
  }

  return { weeks: byWeek.size, top, pickups: uniq, trades: trades.sort((a, b) => a.week - b.week), bench: r1(bench), benchBest };
}

