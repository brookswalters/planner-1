import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { ParseError, getClient, modelFor, rateLimitText } from "@/lib/claude";

// Reads a pasted rental listing into fields for the Add apartment form. Claude sees only the pasted text:
// no budget, Money data, ratings, pros and cons or notes.

const Out = z.object({
  is_listing: z.boolean(),
  name: z.string(),
  url: z.string().nullable(),
  rent: z.number().nullable(),
  fees_month: z.number().nullable(),
  deposit: z.number().nullable(),
  beds: z.number().nullable(),
  baths: z.number().nullable(),
  sqft: z.number().nullable(),
  available_on: z.string().nullable(),
  lease_months: z.number().nullable(),
  pets: z.enum(["yes", "cats", "dogs", "no"]).nullable(),
  pet_rent: z.number().nullable(),
  pet_fee: z.number().nullable(),
  laundry: z.enum(["unit", "building", "none"]).nullable(),
  parking: z.enum(["garage", "lot", "street", "none"]).nullable(),
});

const SYSTEM = `You read an apartment-for-rent listing the user pasted (from Zillow, Apartments.com, Craigslist, a building's site, an email, etc.) and pull out its facts.
Return is_listing=false if the text isn't a rental listing.
- name: the building name and unit if given, else the street address, as written (with city if shown).
- url: the listing's link if one appears in the text, else null.
- rent: monthly rent in dollars. If there's a range, the lowest for the unit described.
- fees_month: required monthly fees on top of rent (amenity, trash, parking, utilities package) added up, else null.
- deposit: security deposit in dollars. beds (0 for a studio), baths, sqft: numbers.
- available_on: move-in date as YYYY-MM-DD if a date is given ("Available now" is null). lease_months: lease length in months.
- pets: yes (cats and dogs), cats (cats only), dogs (dogs allowed), no, or null if not mentioned. pet_rent: monthly; pet_fee: one-time (deposit or fee).
- laundry: unit (washer/dryer in unit), building (shared laundry), none, or null. parking: garage, lot, street, none, or null.
Use null for anything not in the text. Never guess or estimate a number.`;

const num = (v: number | null, lo: number, hi: number, digits = 0) =>
  v == null || !Number.isFinite(v) || v < lo || v > hi ? null : Math.round(v * 10 ** digits) / 10 ** digits;

export type AptDraft = Omit<z.infer<typeof Out>, "is_listing">;

export async function readRental(text: string): Promise<AptDraft> {
  let response;
  try {
    response = await getClient("apartments").beta.messages.parse({
      ...modelFor("text"),
      max_tokens: 1000,
      output_config: { effort: "low", format: betaZodOutputFormat(Out) },
      system: SYSTEM,
      messages: [{ role: "user", content: text.slice(0, 20_000) }],
    });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new ParseError("Claude API key is missing or invalid.", 500);
    if (err instanceof Anthropic.RateLimitError) throw new ParseError(rateLimitText(err), 429);
    if (err instanceof Anthropic.APIError) throw new ParseError(`Claude API error (${err.status ?? "network"}).`);
    throw err;
  }
  const out = response.parsed_output;
  if (response.stop_reason === "refusal" || !out) throw new ParseError("Claude couldn't read that this time.");
  if (!out.is_listing || !out.name.trim()) throw new ParseError("That doesn't look like a rental listing. Paste the listing's details.", 422);
  const url = out.url && /^https?:\/\//i.test(out.url.trim()) ? out.url.trim().slice(0, 2000) : null;
  const date = out.available_on && /^\d{4}-\d{2}-\d{2}$/.test(out.available_on) ? out.available_on : null;
  return {
    name: out.name.trim().slice(0, 200),
    url,
    rent: num(out.rent, 50, 100_000, 2),
    fees_month: num(out.fees_month, 0, 100_000, 2),
    deposit: num(out.deposit, 0, 100_000, 2),
    beds: num(out.beds, 0, 20, 1),
    baths: num(out.baths, 0, 20, 1),
    sqft: num(out.sqft, 50, 20_000),
    available_on: date,
    lease_months: num(out.lease_months, 1, 36),
    pets: out.pets,
    pet_rent: num(out.pet_rent, 0, 10_000, 2),
    pet_fee: num(out.pet_fee, 0, 100_000, 2),
    laundry: out.laundry,
    parking: out.parking,
  };
}
