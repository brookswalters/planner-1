// Read events off a calendar screenshot (Outlook, Apple Calendar, Google; day/week/list views) with Claude.
// Server-only. Called only when the person uploads a screenshot.
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { getClient, PARSE_MODEL, ParseError } from "./claude";
import { REPEATS, type Repeats } from "./event-series";
import { ctToISO, TZ } from "./time";

const ClaudeEvent = z.object({
  title: z.string(),
  date: z.string(),
  start: z.string().nullable(),
  end: z.string().nullable(),
  all_day: z.boolean(),
  repeats: z.enum(REPEATS),
});
// What the browser sends back can leave repeats out.
const InEvent = ClaudeEvent.extend({ repeats: z.enum(REPEATS).catch("none") });
const ClaudeOut = z.object({ events: z.array(ClaudeEvent) });

export type ShotEvent = { title: string; date: string; start: string | null; end: string | null; all_day: boolean; repeats: Repeats };

const SYSTEM = `You read calendar screenshots (Outlook, Apple Calendar on iPhone/iPad/Mac, or Google Calendar: day, week, month or list view) and list every event you can see.

Rules:
- One entry per event block. Use the title exactly as shown (keep names, ticket and system names). If a block shows no title, use "Busy".
- date: YYYY-MM-DD. Use the dates printed in the column headers, the day title (Apple Calendar's day view shows the date above the hours), or the date headings of a list view. If only weekday names are visible, use the week that contains TODAY (Monday–Sunday). If the year isn't visible, use TODAY's year (or next year if that puts the date more than 2 months in the past).
- start / end: 24-hour "HH:MM" local time (${TZ}). Read them from the time printed in the block, or line the block up against the hour labels on the left. Round to the nearest 5 minutes. If the end isn't readable, assume 30 minutes.
- all_day: true for banners at the top of a day (all-day events, OOO, holidays); then start and end are null.
- Apple Calendar list view: each row is one event, with its time (or "all-day") next to it under a date heading.
- A month view that shows only dots for a day has no readable events for it: skip those days.
- Skip things that aren't events: the current-time line, "Free" slots, working-hours shading, the mini month calendar, and the sidebar.
- repeats: "none" unless the screenshot shows it's a recurring meeting: the recurring icon (circular arrows) on the block, or a title that says so ("[Daily]", "Daily", "Weekly", "Biweekly", "Monthly"). Then: "weekdays" for daily meetings, "weekly", "biweekly" (every other week), or "monthly" (the same weekday each month). Recurring icon but no hint how often: "weekly".
- If the image isn't a calendar, return an empty list.`;

const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
const ymd = /^\d{4}-\d{2}-\d{2}$/;

/** Keep only well-formed events; fix up missing/backwards end times. */
export function validateShotEvents(raw: unknown[]): ShotEvent[] {
  const out: ShotEvent[] = [];
  for (const r of raw) {
    const p = InEvent.safeParse(r);
    if (!p.success) continue;
    const e = p.data;
    const title = e.title.trim().slice(0, 200) || "Busy";
    if (!ymd.test(e.date) || Number.isNaN(Date.parse(e.date))) continue;
    if (e.all_day) {
      out.push({ title, date: e.date, start: null, end: null, all_day: true, repeats: e.repeats });
      continue;
    }
    if (!e.start || !hhmm.test(e.start)) continue;
    const toMin = (s: string) => +s.slice(0, 2) * 60 + +s.slice(3, 5);
    let end = e.end && hhmm.test(e.end) ? e.end : null;
    if (!end || toMin(end) <= toMin(e.start)) {
      const m = Math.min(toMin(e.start) + 30, 23 * 60 + 59);
      end = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    }
    out.push({ title, date: e.date, start: e.start, end, all_day: false, repeats: e.repeats });
  }
  return out.sort((a, b) => (a.date + (a.start ?? "")).localeCompare(b.date + (b.start ?? "")));
}

export type ShotCalendar = "work" | "personal";

/** events_cache id prefix for one person's screenshot events of one calendar on one day ("%" for all days). */
export const shotPrefix = (userId: string, calendar: ShotCalendar, date: string) => `${calendar === "work" ? "shot" : "shotp"}|${userId}|${date}|`;

/** Event rows for events_cache, from a screenshot of the work or personal calendar. */
export function shotRows(userId: string, events: Omit<ShotEvent, "repeats">[], calendar: ShotCalendar = "work") {
  const toMin = (s: string) => +s.slice(0, 2) * 60 + +s.slice(3, 5);
  return events.map((e) => {
    const start_at = e.all_day ? ctToISO(e.date, 0) : ctToISO(e.date, toMin(e.start!));
    const end_at = e.all_day ? ctToISO(e.date, 24 * 60) : ctToISO(e.date, toMin(e.end!));
    return {
      id: `${shotPrefix(userId, calendar, e.date)}${e.start ?? "allday"}|${e.title}`.slice(0, 500),
      user_id: userId,
      calendar,
      title: e.title,
      start_at,
      end_at,
      all_day: e.all_day,
      fetched_at: new Date().toISOString(),
    };
  });
}

export async function readCalendarImage(image: { data: string; mediaType: "image/jpeg" | "image/png" | "image/webp" }, today: string, nowLocal: string) {
  const anthropic = getClient();
  let response;
  try {
    response = await anthropic.beta.messages.parse({
      model: PARSE_MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(ClaudeOut) },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: image.mediaType, data: image.data } },
            { type: "text", text: `TODAY: ${today} (it is now ${nowLocal}, ${TZ}). List the events in this calendar screenshot.` },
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
  if (!response.parsed_output) throw new ParseError("Couldn't read events from that screenshot.");
  return validateShotEvents(response.parsed_output.events);
}
