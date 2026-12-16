// Read a car shop invoice or receipt (photo, screenshot or PDF) with Claude. Server-only. Called only
// when the person picks one on the Car page; nothing else from Car goes with it.
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { JOBS, LINE_KINDS, validateReceipt } from "./car-receipt";
import { getClient, PARSE_MODEL, ParseError } from "./claude";

const ClaudeOut = z.object({
  date: z.string().nullable(),
  shop: z.string().nullable(),
  miles: z.number().nullable(),
  total: z.number().nullable(),
  lines: z.array(z.object({ description: z.string(), cost: z.number().nullable(), job: z.enum(JOBS), kind: z.enum(LINE_KINDS) })),
});

const SYSTEM = `You read car repair shop invoices, oil change receipts, dealership service orders and tire shop receipts (photos, screenshots or PDFs) and list what was done and what it cost.

Rules:
- date: the service or invoice date as YYYY-MM-DD, else null.
- shop: the business name (e.g. "Jiffy Lube", "Discount Tire", a dealership), else null.
- miles: the odometer / mileage-in reading as a number, else null. Not a "next service at" sticker number.
- total: the amount charged (grand total including tax), else null.
- lines: one per job. Put a job's parts and labor together in one line with their combined cost (e.g. "Full synthetic oil change" = oil + filter + labor). Use a short plain description.
- job: what kind of maintenance the line is: oil_change, tire_rotation, engine_air_filter, cabin_air_filter, wipers, brakes (pads, rotors, brake fluid, brake inspection), battery, alignment, tires (new tires, mounting, balancing), transmission, coolant, spark_plugs, inspection (state safety or emissions inspection), or none.
- kind: service for routine maintenance, repair for fixing something broken, parts for parts bought alone, fee for tax, shop supplies, disposal and other fees, other for anything else.
- Put tax, shop supplies and environmental fees together in one line "Tax & fees" (kind fee, job none). Use prices after any discounts or coupons.
- Skip recommendations that weren't done ("recommended", "declined", "next visit"), payment info, and ads.
- If it isn't a car service receipt, return an empty lines list.`;

export type ReceiptFile = { data: string; mediaType: "image/jpeg" | "image/png" | "image/webp" | "application/pdf" };

export async function readCarReceipt(file: ReceiptFile, today: string) {
  const anthropic = getClient();
  const source =
    file.mediaType === "application/pdf"
      ? ({ type: "document", source: { type: "base64", media_type: "application/pdf", data: file.data } } as const)
      : ({ type: "image", source: { type: "base64", media_type: file.mediaType, data: file.data } } as const);
  let response;
  try {
    response = await anthropic.beta.messages.parse({
      model: PARSE_MODEL,
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(ClaudeOut) },
      system: SYSTEM,
      messages: [{ role: "user", content: [source, { type: "text", text: `TODAY: ${today}. Read this car service receipt.` }] }],
    });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new ParseError("Claude API key is missing or invalid.", 500);
    if (err instanceof Anthropic.RateLimitError) throw new ParseError("Claude is rate limited. Try again in a minute.", 429);
    if (err instanceof Anthropic.BadRequestError) throw new ParseError("Claude couldn't read that file. Try a clearer photo.", 400);
    if (err instanceof Anthropic.APIError) throw new ParseError(`Claude API error (${err.status ?? "network"}).`);
    throw err;
  }
  if (response.stop_reason === "refusal") throw new ParseError("Claude declined to read that file.", 422);
  if (!response.parsed_output) throw new ParseError("Couldn't read that receipt.");
  return validateReceipt(response.parsed_output, today);
}
