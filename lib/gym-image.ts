// Read gym visits, classes and sauna/steam sessions off a screenshot of a gym or club app (Sports
// Core or any other) with Claude. Server-only. Called only when the person picks a screenshot on the
// Gym page; nothing else from Gym goes with it.
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { getClient, PARSE_MODEL, ParseError } from "./claude";
import { validateGymShot } from "./gym-shot";
import { TZ } from "./time";

const ClaudeItem = z.object({
  date: z.string(),
  time: z.string().nullable(),
  title: z.string(),
  kind: z.string(),
  minutes: z.number().nullable(),
  place: z.string().nullable(),
  booked: z.boolean(),
});
const ClaudeOut = z.object({ items: z.array(ClaudeItem) });

const SYSTEM = `You read screenshots of a gym or athletic club app (for example Sports Core: check-in history, visit history, class schedule, reservations or bookings) and list each visit, class or session you can see.

Rules:
- One entry per visit, check-in, class, court/amenity reservation or session.
- date: YYYY-MM-DD from the dates shown. If only a weekday is shown, use the week that contains TODAY. If the year isn't shown, use TODAY's year (or last year if that would put a past check-in in the future).
- time: start time as 24-hour "HH:MM" (${TZ}) if shown, else null.
- title: the class or activity name as shown ("Spin 45", "Sauna", "Hot Yoga"). For a plain check-in with no activity, use "Gym visit".
- kind, one of: lift (weights, strength, plain gym check-in), run, walk, bike (spin, cycling), swim (pool, lap swim), class (yoga, pilates, barre, HIIT and other group classes), sport (tennis, pickleball, basketball, racquetball, squash and other courts), sauna, steam (steam room), cold (cold plunge, cryo), hottub (hot tub, whirlpool, spa pool), other.
- minutes: the length if shown (from a duration or a start and end), else null.
- place: the club or location name if shown, else null.
- booked: true for something reserved or upcoming (in the future, or labeled booked/reserved/registered/waitlist); false for a visit or class that already happened (checked in, attended, completed, or a past date).
- Skip canceled items, ads, promotions, account balances, billing and member info.
- If the image isn't from a gym or club app, return an empty list.`;

export async function readGymImage(image: { data: string; mediaType: "image/jpeg" | "image/png" | "image/webp" }, today: string, nowLocal: string) {
  const anthropic = getClient();
  let response;
  try {
    response = await anthropic.beta.messages.parse({
      model: PARSE_MODEL,
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(ClaudeOut) },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: image.mediaType, data: image.data } },
            { type: "text", text: `TODAY: ${today} (it is now ${nowLocal}, ${TZ}). List the visits, classes and sessions in this screenshot.` },
          ],
        },
      ],
    });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new ParseError("Claude API key is missing or invalid.", 500);
    if (err instanceof Anthropic.RateLimitError) throw new ParseError("Claude is rate limited. Try again in a minute.", 429);
    if (err instanceof Anthropic.BadRequestError) throw new ParseError("Claude couldn't read that image. Try a smaller or clearer screenshot.", 400);
    if (err instanceof Anthropic.APIError) throw new ParseError(`Claude API error (${err.status ?? "network"}).`);
    throw err;
  }
  if (response.stop_reason === "refusal") throw new ParseError("Claude declined to read that image.", 422);
  if (!response.parsed_output) throw new ParseError("Couldn't read anything from that screenshot.");
  return validateGymShot(response.parsed_output.items, today);
}
