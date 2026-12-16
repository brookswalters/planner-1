// Brain dump without Claude: when what you typed is already a list, split it into tasks here.
// Messy writing (sentences, stories, memories) returns null and goes to Claude as before.
import { addDays, ctToISO, weekdayIndex } from "./time";
import type { Area, DraftTask } from "./types";

const BULLET = /^\s*(?:[-*•–·]|\d{1,2}[.)]|\[ ?[xX ]?\])\s+/;
// Sounds like something that happened (a memory) or a story: leave it to Claude.
const STORY = /\b(went|was|were|saw|watched|won|lost|played|met|had a|last night|yesterday)\b/i;
const MAX_WORDS = 14;

// First match wins. Kept short and boring on purpose; anything off is one tap to fix in the tray.
const AREA_WORDS: [Area, RegExp][] = [
  ["dog_care", /\b(hank|dog|puppy|vet|kibble|dog food|flea|heartworm|groom(er|ing)?|walk the dog)\b/i],
  ["cards", /\b(psa|ebay|comc|slabs?|graded|sports cards?|trading cards?|ship (the )?(card|lot))\b/i],
  ["money", /\b(pay|paid|bill|bank|budget|venmo|zelle|transfer|rent|invoice|credit card|loan|taxes|refund)\b/i],
  ["health", /\b(doctor|dentist|dr\.?|pharmacy|prescription|refill|meds?|vitamins?|therapy|physical|appointment|gym|workout|blood (test|work)|labs)\b/i],
  ["meals", /\b(cook|meal ?prep|recipe|groceries|grocery|dinner|lunch|breakfast|thaw|crock ?pot)\b/i],
  [
    "work",
    /\b(uat|irw|erp|sql|jira|ticket|deploy|release|standup|1:1|one on one|meeting|stakeholders?|requirements?|testers?|defects?|bugs?|report|deck|slides|presentation|slack|client|manager|boss|on-?call|sprint|backlog|brd|project|review pr|pr review|go-?live|tests?|testing|test plan|spec|kickoff|agenda|documentation|onboarding|timesheet|expense report)\b/i,
  ],
  ["home", /\b(clean|laundry|dishes|vacuum|mop|mow|lawn|trash|garbage|recycling|air filter|water filter|furnace|gutters?|declutter|plumber|landlord|repair)\b/i],
];
const STOP = new Set(["the", "and", "for", "with", "from", "into", "about", "this", "that", "call", "email", "text", "send", "make", "get", "buy", "set", "up", "check", "finish", "start", "do", "a", "an", "to", "of", "on", "in", "at", "my"]);
const words = (s: string) => s.toLowerCase().match(/[a-z0-9]{3,}/g)?.filter((w) => !STOP.has(w)) ?? [];

/** Word -> area votes from your own recent tasks, so "FG Tablets" lands where you usually put it. */
export function areaLearner(past: { title: string; area: Area }[]): (text: string) => Area | null {
  const votes = new Map<string, Map<Area, number>>();
  for (const t of past)
    for (const w of new Set(words(t.title))) {
      const m = votes.get(w) ?? new Map<Area, number>();
      m.set(t.area, (m.get(t.area) ?? 0) + 1);
      votes.set(w, m);
    }
  return (text) => {
    const total = new Map<Area, number>();
    for (const w of new Set(words(text))) {
      const m = votes.get(w);
      if (!m) continue;
      const sum = [...m.values()].reduce((a, b) => a + b, 0);
      // a word that shows up in every area says nothing; one that mostly means one area counts
      for (const [a, n] of m) if (n / sum >= 0.6) total.set(a, (total.get(a) ?? 0) + n);
    }
    const best = [...total].sort((a, b) => b[1] - a[1])[0];
    return best && best[1] >= 2 ? best[0] : null;
  };
}

const areaOf = (title: string, learned?: (text: string) => Area | null): Area =>
  AREA_WORDS.find(([, re]) => re.test(title))?.[0] ?? learned?.(title) ?? "personal";

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const DAY_RE = /\b(?:on\s+)?(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?:day|nesday|sday|urday|rsday)?\b/i;

/** Pull a day word out of the text. */
function takeDay(s: string, today: string): { s: string; date: string } {
  let m = s.match(/\b(today|tonight|this evening)\b/i);
  if (m) return { s: s.replace(m[0], " "), date: today };
  m = s.match(/\b(tomorrow|tmrw|tmr)\b/i);
  if (m) return { s: s.replace(m[0], " "), date: addDays(today, 1) };
  m = s.match(/\bnext week\b/i);
  if (m) return { s: s.replace(m[0], " "), date: addDays(today, 7 - weekdayIndex(today)) };
  m = s.match(DAY_RE);
  if (m) {
    const want = DAYS.indexOf(m[1].slice(0, 3).toLowerCase());
    const ahead = (want - weekdayIndex(today) + 7) % 7;
    return { s: s.replace(m[0], " "), date: addDays(today, ahead) };
  }
  return { s, date: today };
}

/** Minutes after midnight from "3", "3pm", "3:30 pm", "15:00", "noon". */
function clock(h: string, min: string | undefined, ampm: string | undefined): number | null {
  let hour = Number(h);
  const m = min ? Number(min) : 0;
  if (hour > 23 || m > 59) return null;
  const ap = ampm?.toLowerCase().replace(/\./g, "");
  if (ap?.startsWith("p") && hour < 12) hour += 12;
  else if (ap?.startsWith("a") && hour === 12) hour = 0;
  else if (!ap && hour >= 1 && hour <= 6) hour += 12; // "at 3" means the afternoon
  return hour * 60 + m;
}

/** "at 3pm" / "@ 10" / "3:30pm" start it then; "by 5" makes it due then. */
function takeTime(s: string): { s: string; start: number | null; due: number | null } {
  if (/\bnoon\b/i.test(s)) {
    const by = /\bby\s+noon\b/i.test(s);
    return { s: s.replace(/\b(at|by|@)?\s*noon\b/i, " "), start: by ? null : 720, due: by ? 720 : null };
  }
  const m =
    s.match(/(?:\b(at|by)\s+|@\s*)(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?|am|pm)?\b/i) ??
    s.match(/()\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?|am|pm)\b/i) ??
    s.match(/()\b(\d{1,2}):(\d{2})()\b/);
  if (!m) return { s, start: null, due: null };
  const mins = clock(m[2], m[3] || undefined, m[4] || undefined);
  if (mins === null) return { s, start: null, due: null };
  const by = m[1]?.toLowerCase() === "by";
  return { s: s.replace(m[0], " "), start: by ? null : mins, due: by ? mins : null };
}

/** Only an explicit length: "(30m)", "30 min", "1h", "1.5 hours". Nothing is guessed. */
function takeLength(s: string): { s: string; minutes: number | null } {
  const m = s.match(/\(?\b(\d+(?:\.\d+)?)\s*(m|min|mins|minutes|h|hr|hrs|hours?)\b\)?/i);
  if (!m) return { s, minutes: null };
  const n = Number(m[1]) * (m[2].toLowerCase().startsWith("h") ? 60 : 1);
  if (n < 5 || n > 600) return { s, minutes: null };
  return { s: s.replace(m[0], " "), minutes: Math.round(n) };
}

function tidy(s: string): string {
  const t = s
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?)])/g, "$1")
    .replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, "")
    .replace(/\b(on|at|by)$/i, "")
    .trim();
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}

type Item = { text: string; context: string | null };

/** Lines (or a comma list on one line) with any heading they sit under. Null when it isn't a list. */
function items(text: string): Item[] | null {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length || lines.length > 40) return null;
  if (lines.length === 1) {
    const parts = lines[0].split(/\s*[;,]\s*|\s+and then\s+/i).filter((p) => p.trim());
    return parts.length > 1 ? parts.map((p) => ({ text: p, context: null })) : [{ text: lines[0], context: null }];
  }
  const out: Item[] = [];
  // "nested" headings own the indented lines under them; "colon" headings ("FG Tablets:") own the
  // bullets right after them, even at the same indent.
  let heading: { text: string; indent: number; kind: "nested" | "colon" } | null = null;
  lines.forEach((line, i) => {
    const indent = line.match(/^\s*/)![0].replace(/\t/g, "  ").length;
    const bulleted = BULLET.test(line);
    const body = line.replace(BULLET, "").trim();
    const next = lines[i + 1];
    const nextIndent = next ? next.match(/^\s*/)![0].replace(/\t/g, "  ").length : -1;
    // A line with indented lines under it (or ending in ":") is a heading, not a task.
    if (next && nextIndent > indent) {
      heading = { text: body.replace(/:$/, "").trim(), indent, kind: "nested" };
      return;
    }
    if (/:$/.test(body) && next) {
      heading = { text: body.replace(/:$/, "").trim(), indent, kind: "colon" };
      return;
    }
    if (heading && indent <= heading.indent && (heading.kind === "nested" || !bulleted)) heading = null;
    out.push({ text: body, context: heading?.text ?? null });
  });
  return out;
}

/**
 * Tasks from a plain list, or null when the text should go to Claude instead
 * (long sentences, something that sounds like a memory, or nothing list-like).
 */
export function quickParse(text: string, today: string, learned?: (text: string) => Area | null): DraftTask[] | null {
  const list = items(text.trim());
  if (!list?.length) return null;
  if (list.some((i) => i.text.split(/\s+/).length > MAX_WORDS || STORY.test(i.text) || /[.?!]\s+\S/.test(i.text))) return null;
  const out: DraftTask[] = [];
  for (const it of list) {
    let s = it.text;
    let priority: 1 | 2 = 2;
    if (/!{1,3}\s*$|\b(asap|urgent|important)\b/i.test(s)) {
      priority = 1;
      s = s.replace(/!+\s*$/, " ").replace(/\b(asap|urgent|important)\b/i, " ");
    }
    const d = takeDay(s, today);
    const t = takeTime(d.s);
    const l = takeLength(t.s);
    const base = tidy(l.s);
    if (!base) continue;
    const title = it.context && !base.toLowerCase().includes(it.context.toLowerCase()) ? `${base} (${it.context})` : base;
    out.push({
      title: title.slice(0, 200),
      area: areaOf(`${title} ${it.context ?? ""}`, learned),
      priority,
      duration_min: l.minutes,
      plan_date: d.date,
      start_at: t.start !== null ? ctToISO(d.date, t.start) : null,
      due_at: t.due !== null ? ctToISO(d.date, t.due) : null,
      notes: null,
    });
  }
  return out.length ? out : null;
}
