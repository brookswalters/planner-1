// Memories (life log): types, kind metadata, and the pure views (passport, on this day, year in review).
import { z } from "zod";

export const MEMORY_KINDS = ["game", "concert", "golf_round", "trip", "milestone", "other"] as const;
export type MemoryKind = (typeof MEMORY_KINDS)[number];

export const KIND_META: Record<MemoryKind, { label: string; emoji: string }> = {
  game: { label: "Game", emoji: "🏟️" },
  concert: { label: "Concert", emoji: "🎤" },
  golf_round: { label: "Golf", emoji: "⛳" },
  trip: { label: "Trip", emoji: "✈️" },
  milestone: { label: "Milestone", emoji: "⭐" },
  other: { label: "Other", emoji: "📌" },
};

export const SPORTS = ["MLB", "NBA", "NFL", "NHL", "MLS", "College football", "College basketball", "Other"];

export type GameDetails = {
  sport?: string | null;
  home_team?: string | null;
  away_team?: string | null;
  home_score?: number | null;
  away_score?: number | null;
  my_team?: string | null;
  result?: "win" | "loss" | "tie" | null; // when the score isn't known
  seat?: string | null;
};
export type GolfDetails = { score?: number | null; link?: string | null };

export type Memory = {
  id: string;
  user_id: string;
  happened_on: string;
  kind: MemoryKind;
  title: string;
  place: string | null;
  people: string[];
  notes: string | null;
  rating: number | null;
  details: GameDetails & GolfDetails & Record<string, unknown>;
  photo_paths: string[];
  created_at: string;
};

/** A memory before it's saved (from the form or the brain dump). */
export type MemoryDraft = Pick<Memory, "happened_on" | "kind" | "title" | "place" | "people" | "notes" | "rating" | "details">;

const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

/** W / L / T for my team, from the score if both are known, otherwise the stated result. */
export function gameResult(d: GameDetails): "W" | "L" | "T" | null {
  const mine = norm(d.my_team);
  const hs = d.home_score;
  const as = d.away_score;
  if (mine && typeof hs === "number" && typeof as === "number") {
    const home = norm(d.home_team);
    const away = norm(d.away_team);
    const isHome = !!home && (home.includes(mine) || mine.includes(home));
    const isAway = !!away && (away.includes(mine) || mine.includes(away));
    if (isHome !== isAway) {
      const [me, them] = isHome ? [hs, as] : [as, hs];
      return me > them ? "W" : me < them ? "L" : "T";
    }
  }
  return d.result === "win" ? "W" : d.result === "loss" ? "L" : d.result === "tie" ? "T" : null;
}

export function scoreLine(d: GameDetails) {
  const teams = d.away_team && d.home_team ? `${d.away_team} at ${d.home_team}` : (d.home_team || d.away_team || "");
  const score = typeof d.home_score === "number" && typeof d.away_score === "number" ? ` · ${d.away_score}–${d.home_score}` : "";
  return teams + score;
}

export type PassportStop = { venue: string; visits: number; w: number; l: number; t: number; sports: string[]; first: string; last: string };

/** Every stadium and arena from game memories, with my record when attending. */
export function passport(memories: Memory[]) {
  const map = new Map<string, PassportStop>();
  for (const m of memories) {
    if (m.kind !== "game" || !m.place?.trim()) continue;
    const key = norm(m.place);
    const s = map.get(key) ?? { venue: m.place.trim(), visits: 0, w: 0, l: 0, t: 0, sports: [], first: m.happened_on, last: m.happened_on };
    s.visits++;
    const r = gameResult(m.details);
    if (r === "W") s.w++;
    else if (r === "L") s.l++;
    else if (r === "T") s.t++;
    const sport = m.details.sport;
    if (sport && !s.sports.includes(sport)) s.sports.push(sport);
    if (m.happened_on < s.first) s.first = m.happened_on;
    if (m.happened_on > s.last) {
      s.last = m.happened_on;
      s.venue = m.place.trim(); // latest spelling wins
    }
    map.set(key, s);
  }
  const stops = [...map.values()].sort((a, b) => b.visits - a.visits || b.last.localeCompare(a.last));
  const total = stops.reduce((acc, s) => ({ w: acc.w + s.w, l: acc.l + s.l, t: acc.t + s.t, games: acc.games + s.visits }), { w: 0, l: 0, t: 0, games: 0 });
  return { stops, total };
}

/** Memories from this month and day in earlier years, newest first. */
export function onThisDay(memories: Memory[], today: string) {
  const md = today.slice(5);
  return memories
    .filter((m) => m.happened_on.slice(5) === md && m.happened_on < today)
    .sort((a, b) => b.happened_on.localeCompare(a.happened_on));
}

const top = (items: string[], n: number) => {
  const counts = new Map<string, { name: string; n: number }>();
  for (const raw of items) {
    const name = raw.trim();
    if (!name) continue;
    const k = name.toLowerCase();
    const c = counts.get(k) ?? { name, n: 0 };
    c.n++;
    counts.set(k, c);
  }
  return [...counts.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).slice(0, n);
};

export function yearInReview(memories: Memory[], year: number) {
  const mine = memories.filter((m) => m.happened_on.startsWith(`${year}-`));
  const byKind = MEMORY_KINDS.map((k) => ({ kind: k, n: mine.filter((m) => m.kind === k).length })).filter((x) => x.n > 0);
  const golf = mine.filter((m) => m.kind === "golf_round" && typeof m.details.score === "number").map((m) => m.details.score as number);
  return {
    total: mine.length,
    byKind,
    places: top(mine.map((m) => m.place ?? ""), 5),
    people: top(mine.flatMap((m) => m.people), 5),
    games: passport(mine).total,
    bestGolf: golf.length ? Math.min(...golf) : null,
    rounds: golf.length,
  };
}

export const yearsOf = (memories: Memory[], thisYear: number) =>
  [...new Set([thisYear, ...memories.map((m) => +m.happened_on.slice(0, 4))])].sort((a, b) => b - a);

/** "Austin, Ken" → ["Austin", "Ken"] */
export const splitPeople = (s: string) =>
  [...new Set(s.split(/[,;\n]|\band\b|&/i).map((x) => x.trim()).filter(Boolean))].slice(0, 30);

// ---- From the brain dump --------------------------------------------------

const ymd = /^\d{4}-\d{2}-\d{2}$/;
const str = (max: number) => z.string().trim().max(max).nullable().catch(null).transform((s) => (s ? s : null));
const int = z.number().int().min(0).max(999).nullable().catch(null);

/** What Claude proposes for a memory, checked before it reaches the review tray. */
export const MemoryDraftSchema = z
  .object({
    kind: z.enum(MEMORY_KINDS).catch("other"),
    title: z.string().trim().min(1).max(200),
    happened_on: z.string().regex(ymd),
    place: str(200),
    people: z.array(z.string().trim().min(1).max(60)).max(30).catch([]),
    notes: str(1000),
    sport: str(40).optional(),
    home_team: str(80).optional(),
    away_team: str(80).optional(),
    home_score: int.optional(),
    away_score: int.optional(),
    my_team: str(80).optional(),
    result: z.enum(["win", "loss", "tie"]).nullable().catch(null).optional(),
    golf_score: int.optional(),
  })
  .transform((m): MemoryDraft => {
    const details: MemoryDraft["details"] = {};
    if (m.kind === "game") {
      for (const k of ["sport", "home_team", "away_team", "home_score", "away_score", "my_team", "result"] as const) {
        if (m[k] !== null && m[k] !== undefined) (details as Record<string, unknown>)[k] = m[k];
      }
    }
    if (m.kind === "golf_round" && m.golf_score != null) details.score = m.golf_score;
    return { kind: m.kind, title: m.title, happened_on: m.happened_on, place: m.place, people: m.people, notes: m.notes, rating: null, details };
  });

export function validateMemoryDrafts(raw: unknown[], today: string): MemoryDraft[] {
  const out: MemoryDraft[] = [];
  for (const item of raw) {
    const r = MemoryDraftSchema.safeParse(item);
    if (!r.success) continue;
    if (r.data.happened_on > today) continue; // a memory is something that already happened
    out.push(r.data);
  }
  return out;
}
