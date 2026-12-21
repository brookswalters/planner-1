// Read a credit card statement (screenshots or a PDF) with Claude. Server-only. Called only when you pick
// statement files to import on the Money page; only those files go to Claude, nothing else from Money.
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { getClient, modelFor, ParseError } from "./claude";
import { STATEMENT_CATEGORIES, validateStatement } from "./statement";

const Out = z.object({
  card: z.string().nullable(),
  last4: z.string().nullable(),
  period_end: z.string().nullable(),
  balance: z.number().nullable(),
  min_due: z.number().nullable(),
  due_date: z.string().nullable(),
  transactions: z.array(
    z.object({
      date: z.string(),
      description: z.string(),
      amount: z.number(),
      kind: z.enum(["charge", "credit", "payment", "fee", "interest"]),
      category: z.string(),
    }),
  ),
});

const SYSTEM = `You read credit card statements (screenshots of a card app or website, or a statement PDF) and list every transaction.

Rules:
- card: the card or issuer name as shown ("Amex Gold", "Chase Sapphire"), else null. last4: the account's last 4 digits if shown, else null.
- period_end: the statement closing date (YYYY-MM-DD), else null. balance: the new/statement balance (what's owed, positive). min_due: the minimum payment due. due_date: the payment due date (YYYY-MM-DD). Null when not shown.
- transactions: every purchase, refund, payment, fee and interest charge listed, one entry each, from all pages/images. Don't list summary totals.
  - date: the transaction date (YYYY-MM-DD); use the statement's year, or the previous year for December dates on a January statement.
  - description: the merchant as printed, without reference numbers.
  - amount: always positive.
  - kind: charge (a purchase), credit (refund or return), payment (a payment to the card), fee, interest.
  - category: your best guess, one of: ${STATEMENT_CATEGORIES.join(", ")}.
- Screenshots of the same statement can overlap: list each transaction once.
- If it isn't a card or bank statement, return null fields and no transactions.`;

export type StatementFile = { data: string; mediaType: "image/jpeg" | "image/png" | "image/webp" | "application/pdf" };

export async function readStatement(files: StatementFile[], today: string) {
  const anthropic = getClient("card_statement");
  const content: Anthropic.Beta.Messages.BetaContentBlockParam[] = files.map((f) =>
    f.mediaType === "application/pdf"
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: f.data } }
      : { type: "image", source: { type: "base64", media_type: f.mediaType, data: f.data } },
  );
  content.push({ type: "text", text: `TODAY: ${today}. List this statement's transactions and its balance and due date.` });
  let response;
  try {
    response = await anthropic.beta.messages.parse(
      {
        ...modelFor("image"),
        max_tokens: 32000,
        output_config: { effort: "low", format: betaZodOutputFormat(Out) },
        system: SYSTEM,
        messages: [{ role: "user", content }],
      },
      { timeout: 115_000 },
    );
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new ParseError("Claude API key is missing or invalid.", 500);
    if (err instanceof Anthropic.RateLimitError) throw new ParseError("Claude is rate limited. Try again in a minute.", 429);
    if (err instanceof Anthropic.BadRequestError) throw new ParseError("Claude couldn't read that file. Try a clearer screenshot or a smaller PDF.", 400);
    if (err instanceof Anthropic.APIConnectionTimeoutError) throw new ParseError("Claude took too long. Try fewer pages at a time.", 504);
    if (err instanceof Anthropic.APIError) throw new ParseError(`Claude API error (${err.status ?? "network"}).`);
    throw err;
  }
  if (response.stop_reason === "refusal") throw new ParseError("Claude declined to read that file.", 422);
  if (response.stop_reason === "max_tokens") throw new ParseError("That statement is too long to read in one go. Try a few pages at a time.", 413);
  if (!response.parsed_output) throw new ParseError("Couldn't read that statement.");
  return validateStatement(response.parsed_output, today);
}
