// Read a fantasy app screenshot (ESPN, Yahoo, any league app) or bet slips with Claude. Server-only.
// Called only when you pick a screenshot on the Sports page; nothing else from Sports goes with it.
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { getClient, modelFor, ParseError, rateLimitText } from "./claude";
import { validateFantasyShot, validateSlips } from "./sports";

const n = z.number().nullable();
const Fantasy = z.object({
  league: z.string().nullable(),
  team: z.string().nullable(),
  wins: n,
  losses: n,
  ties: n,
  rank: n,
  teams: n,
  points_for: n,
  points_against: n,
  week: n,
  my_score: n,
  opp_name: z.string().nullable(),
  opp_score: n,
});
const Slips = z.object({
  slips: z.array(
    z.object({
      placed_on: z.string().nullable(),
      event_at: z.string().nullable(),
      sport: z.string().nullable(),
      event: z.string(),
      pick: z.string(),
      kind: z.enum(["straight", "parlay", "prop", "future", "pickem", "other"]),
      odds: n,
      stake: z.number(),
      result: z.enum(["pending", "won", "lost", "push", "cashout"]),
      payout: n,
      book: z.string().nullable(),
      funding: z.enum(["cash", "bonus"]),
      live: z.boolean(),
    }),
  ),
});

const FANTASY = `You read a screenshot from a fantasy football app (ESPN, Yahoo, Sleeper, NFL, CBS or similar) and pull out the person's own team.

- league: the league name, else null. team: the person's team name (the one marked as theirs, "My Team", or the one the screen is about), else null.
- wins, losses, ties: their record. rank: their place in the standings. teams: how many teams are in the league.
- points_for / points_against: season totals if shown.
- week, my_score, opp_name, opp_score: the matchup shown (their score, the opponent's team name and score), else null.
- Use null for anything not on the screen. Don't guess.`;

const SLIPS = `You read screenshots of sportsbook or pick'em bet slips and list each bet.

- event: the game or event ("Chiefs vs Bills"); for a parlay, a short summary of the legs. pick: what was picked ("Chiefs -3.5", "Over 47.5", "3-leg parlay").
- kind: straight, parlay, prop, future, pickem (a pick'em / DFS entry like a 3-pick at 6x), or other. odds: American odds as a number (+150 → 150, -110 → -110); for a pick'em entry, convert the payout multiplier (6x → 500, 3x → 200, 1.5x → -200); else null.
- stake: the amount wagered. payout: the total returned for a settled win or cash out, else null. For a cash bet that includes the stake; a bonus bet returns only the winnings.
- funding: "bonus" if it was paid with a bonus bet, free bet, bet credit, site credit, token or promo money; else "cash".
- live: true if the slip marks it as a live or in-game bet; else false.
- result: pending, won, lost, push or cashout. book: the sportsbook or app name, else null. sport: NFL, NBA, College football, etc., else null.
- placed_on: the date placed as YYYY-MM-DD, else null. event_at: the game's start as an ISO date-time, else null.
- If it isn't a bet slip, return an empty slips list.`;

export type ShotFile = { data: string; mediaType: "image/jpeg" | "image/png" | "image/webp" };

export async function readSportsShot(mode: "fantasy" | "slips", files: ShotFile[], today: string) {
  const anthropic = getClient("sports_shot");
  const content: Anthropic.Beta.Messages.BetaContentBlockParam[] = files.map((f) => ({ type: "image", source: { type: "base64", media_type: f.mediaType, data: f.data } }));
  content.push({ type: "text", text: `TODAY: ${today}.` });
  let response;
  try {
    response = await anthropic.beta.messages.parse(
      {
        ...modelFor("image"),
        max_tokens: 8000,
        output_config: { effort: "low", format: betaZodOutputFormat(mode === "fantasy" ? Fantasy : Slips) },
        system: mode === "fantasy" ? FANTASY : SLIPS,
        messages: [{ role: "user", content }],
      },
      { timeout: 55_000 },
    );
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new ParseError("Claude API key is missing or invalid.", 500);
    if (err instanceof Anthropic.RateLimitError) throw new ParseError(rateLimitText(err), 429);
    if (err instanceof Anthropic.BadRequestError) throw new ParseError("Claude couldn't read that screenshot. Try a clearer one.", 400);
    if (err instanceof Anthropic.APIConnectionTimeoutError) throw new ParseError("Claude took too long. Try one screenshot at a time.", 504);
    if (err instanceof Anthropic.APIError) throw new ParseError(`Claude API error (${err.status ?? "network"}).`);
    throw err;
  }
  if (response.stop_reason === "refusal") throw new ParseError("Claude declined to read that screenshot.", 422);
  const out = response.parsed_output as unknown;
  if (!out) throw new ParseError("Couldn't read that screenshot.");
  if (mode === "fantasy") return { fantasy: validateFantasyShot(out) };
  return { slips: validateSlips((out as { slips?: unknown }).slips, today) };
}
