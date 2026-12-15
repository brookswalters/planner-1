import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { PARSE_MODEL, ParseError, getClient } from "@/lib/claude";

// Reads a pasted real-estate listing into fields for the Add home form. Claude sees only the pasted
// listing text: no budget, savings, Money data or notes.

const ListingOut = z.object({
  is_listing: z.boolean(),
  address: z.string(),
  url: z.string().nullable(),
  price: z.number().nullable(),
  beds: z.number().nullable(),
  baths: z.number().nullable(),
  sqft: z.number().nullable(),
  year_built: z.number().nullable(),
  hoa_month: z.number().nullable(),
  tax_year: z.number().nullable(),
});

const SYSTEM = `You read a home-for-sale listing the user pasted (from Zillow, Realtor.com, Redfin, an agent's email, etc.) and pull out its facts.
Return is_listing=false if the text isn't a home listing.
- address: the full street address with city and state, as written.
- url: the listing's link if one appears in the text, else null.
- price: the current list price in dollars (a number). If it was reduced, the new price.
- beds, baths: numbers (2.5 baths stays 2.5). sqft: finished living area in square feet.
- year_built: the year. hoa_month: HOA dues per month (convert yearly/quarterly to monthly), null if none listed.
- tax_year: the annual property tax in dollars if shown, else null.
Use null for anything not in the text. Never guess or estimate a number.`;

const num = (n: number | null, lo: number, hi: number, digits = 0) =>
  n == null || !Number.isFinite(n) || n < lo || n > hi ? null : Math.round(n * 10 ** digits) / 10 ** digits;

export type ListingDraft = {
  address: string;
  url: string | null;
  price: number | null;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  year_built: number | null;
  hoa_month: number | null;
  tax_year: number | null;
};

export async function readListing(text: string): Promise<ListingDraft> {
  const content = text.slice(0, 20_000);
  let response;
  try {
    response = await getClient().beta.messages.parse({
      model: PARSE_MODEL,
      max_tokens: 1000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(ListingOut) },
      system: SYSTEM,
      messages: [{ role: "user", content }],
    });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new ParseError("Claude API key is missing or invalid.", 500);
    if (err instanceof Anthropic.RateLimitError) throw new ParseError("Claude is rate limited. Try again in a minute.", 429);
    if (err instanceof Anthropic.APIError) throw new ParseError(`Claude API error (${err.status ?? "network"}).`);
    throw err;
  }
  const out = response.parsed_output;
  if (response.stop_reason === "refusal" || !out) throw new ParseError("Claude couldn't read that this time.");
  if (!out.is_listing || !out.address.trim())
    throw new ParseError("That doesn't look like a home listing. Paste the listing's details.", 422);
  const url = out.url && /^https?:\/\//i.test(out.url.trim()) ? out.url.trim().slice(0, 2000) : null;
  return {
    address: out.address.trim().slice(0, 300),
    url,
    price: num(out.price, 1000, 100_000_000),
    beds: num(out.beds, 0, 50, 1),
    baths: num(out.baths, 0, 50, 1),
    sqft: num(out.sqft, 100, 100_000),
    year_built: num(out.year_built, 1700, 2100),
    hoa_month: num(out.hoa_month, 0, 100_000, 2),
    tax_year: num(out.tax_year, 0, 1_000_000, 2),
  };
}
