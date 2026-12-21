// Sleeper's public, read-only API (no key, no login): your leagues, standings and matchups.
// Server-only. Sends only your Sleeper username and league ids to Sleeper.
import "server-only";

const BASE = () => process.env.SLEEPER_BASE || "https://api.sleeper.app";

export class SleeperError extends Error {
  constructor(
    message: string,
    public status = 502,
  ) {
    super(message);
  }
}

async function get<T>(path: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE()}/v1${path}`, { headers: { accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new SleeperError("Couldn't reach Sleeper. Try again in a minute.");
  }
  if (res.status === 404) throw new SleeperError("Sleeper didn't find that.", 404);
  if (!res.ok) throw new SleeperError(`Sleeper error (${res.status}).`);
  return (await res.json()) as T;
}

export type SleeperState = { season: string; week: number; display_week?: number; season_type: string; league_season?: string };
export type SleeperLeague = {
  league_id: string;
  name: string;
  season: string;
  status: string;
  total_rosters: number;
  draft_id?: string | null;
  settings?: { playoff_week_start?: number } | null;
};

export const sleeper = {
  user: (username: string) => get<{ user_id: string; username: string; display_name?: string } | null>(`/user/${encodeURIComponent(username)}`),
  state: () => get<SleeperState>("/state/nfl"),
  leagues: (userId: string, season: string) => get<SleeperLeague[] | null>(`/user/${userId}/leagues/nfl/${season}`),
  rosters: (leagueId: string) => get<Parameters<typeof import("./sports").sleeperTeam>[1]>(`/league/${leagueId}/rosters`),
  users: (leagueId: string) => get<Parameters<typeof import("./sports").sleeperTeam>[2]>(`/league/${leagueId}/users`),
  matchups: (leagueId: string, week: number) => get<NonNullable<Parameters<typeof import("./sports").sleeperTeam>[3]>>(`/league/${leagueId}/matchups/${week}`),
  draft: (draftId: string) => get<{ start_time?: number | null; status?: string } | null>(`/draft/${draftId}`),
};
