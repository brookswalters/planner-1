// Claude's weekly summary. Server-only. It gets the week's numbers and nothing else:
// no task titles, no goal names, no Goals notes.
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { getClient, PARSE_MODEL, ParseError } from "./claude";
import { metricsForPrompt, type ReviewMetrics } from "./review";

const Out = z.object({ summary: z.string(), try_next: z.string() });

const SYSTEM = `You write a short weekly review for someone's personal planner, using only the numbers you're given.

- summary: exactly 3 sentences. Say what went well first, then what slipped, plainly and kindly. No guilt, no hype, no exclamation marks, no emoji. Use the actual numbers. Don't invent details beyond the numbers.
- try_next: one concrete, small thing to try next week, in one sentence, tied to the weakest number (for example planning the night before, a smaller Top 3, or protecting a goal on the hardest day).
- If a week is only partly over, talk about it as "so far".`;

export async function writeWeeklySummary(m: ReviewMetrics, name: string) {
  const anthropic = getClient();
  let response;
  try {
    response = await anthropic.beta.messages.parse({
      model: PARSE_MODEL,
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(Out) },
      system: SYSTEM,
      messages: [{ role: "user", content: `${name}'s week, in numbers:\n${metricsForPrompt(m)}` }],
    });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new ParseError("Claude API key is missing or invalid.", 500);
    if (err instanceof Anthropic.RateLimitError) throw new ParseError("Claude is rate limited. Try again in a minute.", 429);
    if (err instanceof Anthropic.APIError) throw new ParseError(`Claude API error (${err.status ?? "network"}).`);
    throw err;
  }
  if (response.stop_reason === "refusal" || !response.parsed_output) throw new ParseError("Couldn't write a summary this time.");
  const { summary, try_next } = response.parsed_output;
  return { summary: summary.trim().slice(0, 1200), try_next: try_next.trim().slice(0, 400) };
}
