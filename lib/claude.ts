// One place for the brain-dump prompt, its schemas, and the Claude call.
// Server-only: imported by app/api/parse. Never import Goals data here.
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { MEMORY_KINDS, validateMemoryDrafts, type MemoryDraft } from "./memories";
import { AREAS, type DraftTask } from "./types";
import { ctToISO, todayCT, TZ } from "./time";
import { LIMIT_MARK, LIMIT_TEXT, limitState, totalCost, type Feature } from "./claude-usage";

const DEFAULT_MODEL = "claude-sonnet-5-5";
// Which Claude model to use, set in Vercel (no code change): CLAUDE_MODEL_TYPED for typed text
// (brain dump, recipes, reviews, résumé bullets, ...) and CLAUDE_MODEL_IMAGES for anything that
// reads a picture (Pencil pages, calendar/gym screenshots, car receipts). Unset = Sonnet.
const pick = (v: string | undefined) => (v && /^claude-[a-z0-9-]+$/.test(v.trim()) ? v.trim() : DEFAULT_MODEL);
// Models that can hand a declined request to another model on the server (Haiku can't).
const HAS_FALLBACK = /^claude-(sonnet-5-5|opus-5-5|opus-5|fable-5-[12]|mythos-5-[12])$/;

/** Model settings for one Claude call: spread into messages.parse(). */
export function modelFor(kind: "text" | "image"): { model: string; betas?: ["server-side-fallback-2026-07-01"]; fallbacks?: "default" } {
  const model = pick(kind === "image" ? process.env.CLAUDE_MODEL_IMAGES : process.env.CLAUDE_MODEL_TYPED);
  return HAS_FALLBACK.test(model) ? { model, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : { model };
}

// Shape Claude must produce (structured outputs). Kept to plain types the
// structured-output grammar supports; stricter checks happen in DraftTaskSchema.
const ClaudeTask = z.object({
  title: z.string(),
  area: z.enum(AREAS),
  priority: z.number().int(),
  duration_min: z.number().int().nullable(),
  plan_date: z.string(),
  start_at: z.string().nullable(),
  due_at: z.string().nullable(),
  notes: z.string().nullable(),
  project: z.string().nullable().optional(),
});
const ClaudeMemory = z.object({
  kind: z.enum(MEMORY_KINDS),
  title: z.string(),
  happened_on: z.string(),
  place: z.string().nullable(),
  people: z.array(z.string()),
  notes: z.string().nullable(),
  sport: z.string().nullable(),
  home_team: z.string().nullable(),
  away_team: z.string().nullable(),
  home_score: z.number().int().nullable(),
  away_score: z.number().int().nullable(),
  my_team: z.string().nullable(),
  result: z.enum(["win", "loss", "tie"]).nullable(),
  golf_score: z.number().int().nullable(),
});
const ClaudeOutput = z.object({
  tasks: z.array(ClaudeTask),
  memories: z.array(ClaudeMemory),
  groceries: z.array(z.string()).optional(),
  done_on_board: z.array(z.string()).optional(),
});

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const isoInstant = z
  .string()
  .refine((s) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s) && !Number.isNaN(Date.parse(s)), "not an ISO datetime")
  .transform((s) => new Date(s).toISOString());

/** Strict validation of what we hand to the review tray. */
export const DraftTaskSchema = z.object({
  title: z.string().trim().min(1).max(200),
  area: z.enum(AREAS),
  priority: z.coerce.number().int().min(1).max(3).catch(2).transform((n) => n as 1 | 2 | 3),
  duration_min: z.number().int().min(5).max(600).nullable().catch(null),
  plan_date: isoDate,
  start_at: isoInstant.nullable().catch(null),
  due_at: isoInstant.nullable().catch(null),
  notes: z.string().trim().max(1000).nullable().transform((s) => (s ? s : null)),
  project: z.string().trim().max(120).nullable().optional().catch(null).transform((s) => (s ? s : null)),
});
export const DraftTaskListSchema = z.array(DraftTaskSchema);

function systemPrompt(name: string, hints: string | null) {
  return `You turn ${name}'s messy brain dump (typed, dictated, or handwritten with Apple Pencil Scribble, so expect typos and run-ons) into clean, actionable tasks for their daily planner.

Rules:
- One task per distinct action. Split run-on sentences. Drop filler ("ok so", "um", "also need to").
- Titles: short imperative phrases, max ~8 words, keep names and ticket/system names exactly (e.g. "Email Dana the Q3 report").
- Do not create a task that duplicates one in OPEN_TASKS (same action, even if worded differently). Skip it.
- area is one of: work, personal, dog_care, money, cards, home, meals, health.
  - work: their job: tickets, reports, projects, meetings, coworkers.
  - dog_care: pets (dogs and cats): vet, food, meds, flea/tick, walks, litter, grooming.
  - money: bills, payments, budget, bank, credit cards (the financial kind), taxes.
  - cards: sports cards, eBay listings, shipping card orders, card shows.
  - home: chores and cleaning, laundry, house upkeep and repairs (furnace filter, gutters), car maintenance.
  - meals: cooking, meal prep, recipes, grocery shopping, thawing food for dinner.
  - health: their own doctor, dentist and eye appointments, prescriptions and refills, pharmacy, therapy.
  - personal: everything else.${hints ? `\n- ABOUT ${name.toUpperCase()} (use to pick the right area and keep names exact): ${hints}` : ""}
- priority: 1 high (deadline today, blocking someone, or they said urgent/must), 2 medium (default), 3 low (nice to have, "maybe", "if time").
- duration_min: a realistic estimate in minutes (5–240), or null if truly unknowable. Quick errands 10–15, emails 5–10, reports 45–90.
- plan_date: the day they intend to do it, as YYYY-MM-DD. Default TODAY. Resolve "tomorrow", "Friday", "next week" (= next Monday) relative to TODAY.
- start_at: only when they name a time ("at 2", "after lunch" = 13:00, "morning" = leave null). Use ISO 8601 with the correct ${TZ} UTC offset, e.g. 2026-03-10T14:00:00-05:00. Never place a task on top of a CALENDAR event; if the named time collides, move it to the next free slot right after that event. Bare hours 1–6 mean PM, 7–11 mean AM.
- due_at: only for a deadline ("due by Friday 5pm", "before the 3pm meeting", "by Christmas Eve"). ISO 8601 with offset. A deadline with no time of day ("by Friday") is 23:59 local that day. plan_date stays the day to work on it (today unless they said otherwise). Otherwise null.
- notes: only details that do not fit in the title (numbers, links, who asked). Otherwise null.
- project: work tasks only. The name from PROJECTS when the task belongs to one, or the heading a work list sits under ("RTC Project" then bullets: project "RTC", and leave the project name out of the titles). Otherwise null.
- If the dump contains nothing actionable, return an empty tasks list.
- Things to buy that belong on a grocery/shopping list (a "Grocery list" or "Groceries" heading and what's under it, "add eggs to groceries", or a plain list of store items like "ketchup, paper towels, dry erase marker") go in groceries, one item per entry, as the plain item name with any amount ("2 lb chicken thighs", "paper towels"). Do not also make tasks for them, and do not add a "get groceries" task (the app offers one). Anything else, or if unsure, is a task. Otherwise return an empty groceries list.

Memories (a separate list):
- Something ${name} already DID and would want to remember (went to a game, a concert, played a round of golf, a trip, a milestone like a promotion or a first) is a memory, not a task. Errands and chores that got done ("did laundry", "paid the bill") are neither: skip them.
- Only past tense. "Going to the Bucks game Friday" is a task (or nothing), not a memory.
- kind: game (pro or college sports they attended), concert, golf_round, trip, milestone, other.
- title: short, e.g. "Bucks vs Bulls", "Zach Bryan concert", "Round at Brown Deer". happened_on: YYYY-MM-DD, resolve "last night", "Saturday" relative to TODAY (in the past). Default TODAY.
- place: venue, course or city if stated. people: first names of who they were with (not ${name}).
- For games: sport (MLB, NBA, NFL, NHL, MLS, College football, College basketball, Other), home_team / away_team when known, scores when stated, my_team = the team ${name} was rooting for if clear, result = win/loss/tie for my_team when stated without a score ("they won"). For golf: golf_score if stated. Everything not stated is null.
- notes: anything else worth keeping. If nothing is a memory, return an empty memories list.`;
}

export type ParseContext = {
  text: string; // typed dump; empty when the dump is a handwritten image
  image?: { data: string; mediaType: "image/png" | "image/jpeg" }; // an Apple Pencil page, or a photo (below)
  photo?: boolean; // the image is a photo of a whiteboard, notebook page or sticky note
  name: string; // the person's display name
  hints: string | null; // their own "about me" notes from Settings
  today: string; // YYYY-MM-DD in America/Chicago
  nowLocal: string; // human-readable current time in Chicago
  openTasks: { title: string; area: string; start_at: string | null }[];
  doneTasks?: { title: string }[]; // photo only: finished lately, so the board lines for them can be erased
  projects: string[]; // active Work project names
  events: { title: string | null; start_at: string | null; end_at: string | null; all_day: boolean }[];
};

export class ParseError extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

// One client per feature, so each call's token counts are filed under what it was for.
const clients = new Map<Feature, Anthropic>();
export function getClient(feature: Feature) {
  if (!process.env.ANTHROPIC_API_KEY) throw new ParseError("ANTHROPIC_API_KEY is not set on the server.", 500);
  let c = clients.get(feature);
  if (!c) {
    c = new Anthropic({ fetch: usageFetch(feature) }); // reads ANTHROPIC_API_KEY
    clients.set(feature, c);
  }
  return c;
}

/** Wraps fetch: after a successful Messages call, saves its token counts (only the counts) for Settings → Claude usage. */
function usageFetch(feature: Feature): typeof fetch {
  return async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (/\/v1\/messages(\?|$)/.test(url) && (await pausedForLimit())) {
      // Looks like a rate limit to the SDK (so every feature already handles it), and tells it not to retry.
      return new Response(JSON.stringify({ type: "error", error: { type: "rate_limit_error", message: `${LIMIT_MARK}: paused at your monthly limit` } }), {
        status: 429,
        headers: { "content-type": "application/json", "x-should-retry": "false" },
      });
    }
    const res = await fetch(input, init);
    try {
      if (res.ok && /\/v1\/messages(\?|$)/.test(url) && (res.headers.get("content-type") ?? "").includes("application/json")) {
        const j = (await res.clone().json()) as { model?: string; usage?: Record<string, number | null | undefined> };
        if (j.usage) await saveUsage(feature, String(j.model ?? "unknown"), j.usage);
      }
    } catch {
      // Never let bookkeeping break the feature.
    }
    return res;
  };
}

/** True when you've asked Claude features to pause at your monthly limit and this month's estimate has reached it. */
async function pausedForLimit(): Promise<boolean> {
  try {
    const { supabaseServer } = await import("./supabase/server");
    const sb = await supabaseServer();
    const { data: set } = await sb.from("claude_settings").select("monthly_limit, pause_at_limit").maybeSingle();
    if (!set?.pause_at_limit || !set.monthly_limit) return false;
    const { data: rows } = await sb
      .from("claude_usage")
      .select("model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens")
      .gte("at", ctToISO(todayCT().slice(0, 7) + "-01", 0))
      .limit(20000);
    return limitState(totalCost(rows ?? []), set.monthly_limit)?.level === "over";
  } catch {
    return false; // No table yet, or no sign-in: never block on bookkeeping.
  }
}

/** What to tell you when Claude says "slow down": your own monthly pause, or a real rate limit. */
export function rateLimitText(err: unknown) {
  return err instanceof Error && err.message.includes(LIMIT_MARK) ? LIMIT_TEXT : "Claude is rate limited. Try again in a minute.";
}

async function saveUsage(feature: Feature, model: string, u: Record<string, number | null | undefined>) {
  const n = (v: number | null | undefined) => (typeof v === "number" && v > 0 ? Math.round(v) : 0);
  // Acts as the signed-in user (RLS); outside a request (no sign-in) it quietly saves nothing.
  const { supabaseServer } = await import("./supabase/server");
  const sb = await supabaseServer();
  await sb.from("claude_usage").insert({
    feature,
    model: model.slice(0, 80),
    input_tokens: n(u.input_tokens),
    output_tokens: n(u.output_tokens),
    cache_read_tokens: n(u.cache_read_input_tokens),
    cache_write_tokens: n(u.cache_creation_input_tokens),
  });
}

export async function parseBrainDump(ctx: ParseContext): Promise<{ tasks: DraftTask[]; memories: MemoryDraft[]; groceries: string[]; erase: string[] }> {
  const userContent = [
    `TODAY: ${ctx.today} (timezone ${TZ}; it is now ${ctx.nowLocal})`,
    `${ctx.photo ? "OPEN_TASKS (already in the planner, do not duplicate; a board often still lists them)" : "OPEN_TASKS (already planned for today, do not duplicate)"}:\n${
      ctx.openTasks.length ? ctx.openTasks.map((t) => `- ${t.title} [${t.area}]${t.start_at ? ` @ ${t.start_at}` : ""}`).join("\n") : "(none)"
    }`,
    ...(ctx.photo && ctx.doneTasks?.length
      ? [
          `DONE_TASKS (finished in the planner lately; a board line for one of these is not a task: put that DONE_TASKS title, exactly as written here, in done_on_board instead):\n${ctx.doneTasks
            .map((t) => `- ${t.title}`)
            .join("\n")}`,
        ]
      : []),
    `PROJECTS (their Work projects):\n${ctx.projects.length ? ctx.projects.map((p) => `- ${p}`).join("\n") : "(none)"}`,
    `CALENDAR (today's events, avoid these times):\n${
      ctx.events.length
        ? ctx.events.map((e) => `- ${e.title ?? "Busy"}: ${e.all_day ? "all day" : `${e.start_at} to ${e.end_at}`}`).join("\n")
        : "(none)"
    }`,
    ctx.photo
      ? "BRAIN_DUMP: a photo of a whiteboard, notebook page or sticky note, attached. Read ONLY the handwriting on that board or paper. Ignore everything else in the photo: computer screens, printed documents, the room, and any names or text that isn't handwritten on the board. A heading like “To Do” or “To Do Board” is a title, not a task. Skip lines that are crossed out, erased, checked off or ticked. Read every other line, including arrows and bullets; if a word is unclear, use the most likely reading for a to-do list."
      : ctx.image
      ? "BRAIN_DUMP: handwritten with Apple Pencil, in the attached image. Read every line, including arrows and bullets. Skip words that are crossed out, scribbles and doodles. If a word is unclear, use the most likely reading for a to-do list."
      : `BRAIN_DUMP:\n<<<\n${ctx.text}\n>>>`,
  ].join("\n\n");
  const content: Anthropic.Beta.BetaContentBlockParam[] | string = ctx.image
    ? [
        { type: "image", source: { type: "base64", media_type: ctx.image.mediaType, data: ctx.image.data } },
        { type: "text", text: userContent },
      ]
    : userContent;

  const anthropic = getClient("brain_dump");
  let response;
  try {
    response = await anthropic.beta.messages.parse({
      ...modelFor(ctx.image ? "image" : "text"),
      max_tokens: 16000,
      output_config: { effort: "low", format: betaZodOutputFormat(ClaudeOutput) },
      system: systemPrompt(ctx.name, ctx.hints),
      messages: [{ role: "user", content }],
    });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new ParseError("Claude API key is missing or invalid.", 500);
    if (err instanceof Anthropic.RateLimitError) throw new ParseError(rateLimitText(err), 429);
    if (err instanceof Anthropic.BadRequestError && ctx.image) throw new ParseError("Claude couldn't read that page. Try again.", 400);
    if (err instanceof Anthropic.APIError) throw new ParseError(`Claude API error (${err.status ?? "network"}).`);
    throw err;
  }

  if (response.stop_reason === "refusal") throw new ParseError("Claude declined to parse that text.", 422);
  if (response.stop_reason === "max_tokens") throw new ParseError("That dump was too long to parse in one go. Split it up.", 413);
  if (!response.parsed_output) throw new ParseError("Claude returned something that was not valid JSON.");

  return {
    tasks: validateDrafts(response.parsed_output.tasks, ctx.today),
    memories: validateMemoryDrafts(response.parsed_output.memories ?? [], ctx.today),
    groceries: cleanGroceries(response.parsed_output.groceries ?? []),
    erase: eraseList(response.parsed_output.done_on_board ?? [], ctx.doneTasks ?? []),
  };
}

/** Board lines Claude matched to finished tasks: only real finished titles, once each, at most 30. */
export function eraseList(raw: unknown[], done: { title: string }[]): string[] {
  const byKey = new Map(done.map((t) => [t.title.trim().toLowerCase(), t.title.trim()]));
  const out = new Set<string>();
  for (const r of raw) {
    const hit = typeof r === "string" ? byKey.get(r.trim().toLowerCase()) : undefined;
    if (hit) out.add(hit);
  }
  return [...out].slice(0, 30);
}

/** Claude's grocery items: trimmed, no repeats, at most 60. */
export function cleanGroceries(raw: unknown[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const g of raw) {
    if (typeof g !== "string") continue;
    const t = g.replace(/\s+/g, " ").trim().slice(0, 200);
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
  }
  return out.slice(0, 60);
}

/** Validate Claude's tasks; drop any that fail rather than failing the whole dump. */
export function validateDrafts(raw: unknown[], today: string): DraftTask[] {
  const out: DraftTask[] = [];
  for (const item of raw) {
    const r = DraftTaskSchema.safeParse(item);
    if (!r.success) continue;
    const t = r.data;
    out.push({ ...t, plan_date: t.plan_date < today ? today : t.plan_date, project: t.area === "work" ? t.project : null });
  }
  return out;
}
