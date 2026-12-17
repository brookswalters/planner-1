// Brain dump without Claude: when what you typed is already a list, split it into tasks here.
// Messy writing (sentences, stories, memories) returns null and goes to Claude as before.
import { dueOnDay } from "./due";
import { addDays, ctToISO, weekdayIndex } from "./time";
import type { Area, DraftTask } from "./types";
import { projectKey, projectName } from "./work";

// "-", "*", "•", "=" / "+" / ">" (easy typos for a dash), "1." / "1)", "[ ]" / "[x]"
const BULLET = /^\s*(?:[-*•–·=+>]|\d{1,2}[.)]|\[ ?[xX ]?\])\s+/;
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

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?";
const DUE_DAY =
  "today|tonight|tomorrow|tmrw|tmr|next week|end of (?:the )?week|eow|christmas eve|christmas|new year'?s eve|new year'?s|" +
  "(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?:day|nesday|sday|urday|rsday)?|" +
  `\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?|${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?`;
const AMPM = "(a\\.?m\\.?|p\\.?m\\.?|am|pm)";
// "at 3" / "@ 3:30pm" / "5pm" / "noon" right after the day
const DUE_TIME = `(?:\\s*(?:at|@)\\s*(\\d{1,2})(?::(\\d{2}))?\\s*${AMPM}?|\\s*(\\d{1,2})(?::(\\d{2}))?\\s*${AMPM}|\\s*(?:at\\s+)?(noon))?`;
const DUE_RE = new RegExp(`\\b(?:due(?:\\s+(?:by|on))?|by|before|deadline:?)\\s+(?:the\\s+)?(?:(?:this|on)\\s+)?(${DUE_DAY})\\b${DUE_TIME}`, "i");

/** A month and day on or after today (12/1 typed on Dec 17 means next year). */
function nextDate(today: string, month: number, day: number, year?: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  let y = year ?? Number(today.slice(0, 4));
  if (year !== undefined && year < 100) y = 2000 + year;
  let d = `${y}-${pad(month)}-${pad(day)}`;
  if (year === undefined && d < today) d = `${y + 1}-${pad(month)}-${pad(day)}`;
  return d;
}

/** The day a deadline word means. */
function dueDate(word: string, today: string): string | null {
  const w = word.toLowerCase().replace(/\s+/g, " ");
  if (w === "today" || w === "tonight") return today;
  if (/^(tomorrow|tmrw|tmr)$/.test(w)) return addDays(today, 1);
  if (w === "next week") return addDays(today, 7 - weekdayIndex(today));
  if (/^(end of (the )?week|eow)$/.test(w)) return addDays(today, (4 - weekdayIndex(today) + 7) % 7); // Friday
  if (w === "christmas eve") return nextDate(today, 12, 24);
  if (w === "christmas") return nextDate(today, 12, 25);
  if (/^new year'?s eve$/.test(w)) return nextDate(today, 12, 31);
  if (/^new year'?s$/.test(w)) return nextDate(today, 1, 1);
  let m = w.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if (m) return nextDate(today, Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : undefined);
  m = w.match(/^([a-z]{3})[a-z]*\.?\s+(\d{1,2})/);
  if (m && MONTHS.includes(m[1])) return nextDate(today, MONTHS.indexOf(m[1]) + 1, Number(m[2]));
  const want = DAYS.indexOf(w.slice(0, 3));
  if (want >= 0) return addDays(today, (want - weekdayIndex(today) + 7) % 7);
  return null;
}

/** "by Friday", "due 12/24 at 5pm", "before Christmas Eve": a deadline. With no time it's due by the end of that day. */
function takeDue(s: string, today: string): { s: string; due: string | null } {
  const m = s.match(DUE_RE);
  if (!m) return { s, due: null };
  const date = dueDate(m[1], today);
  if (!date) return { s, due: null };
  let mins: number | null = null;
  if (m[8]) mins = 720;
  else if (m[2]) mins = clock(m[2], m[3] || undefined, m[4] || undefined);
  else if (m[5]) mins = clock(m[5], m[6] || undefined, m[7] || undefined);
  return { s: s.replace(m[0], " "), due: mins !== null ? ctToISO(date, mins) : dueOnDay(date) };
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

/** group: the heading reads like a task ("Wrap all the gifts", "(Gifts group)"), so it becomes one with these as its steps. */
type Item = { text: string; context: string | null; parent: number | null; group?: boolean };

/** "(Wrap all gifts Group):" -> "Wrap all gifts", and whether it reads like a task of its own. */
function headingOf(body: string): { text: string; group: boolean } {
  let t = body.replace(/:$/, "").trim();
  // "(Wrap all gifts group) by Dec 23": set the deadline aside so the brackets and "group" still read
  const due = t.match(DUE_RE);
  const tail = due && t.endsWith(due[0]) ? due[0] : "";
  if (tail) t = t.slice(0, -tail.length).replace(/[\s:,–-]+$/, "").trim();
  const wrapped = /^[([{].*[)\]}]$/.test(t);
  if (wrapped) t = t.slice(1, -1).trim();
  const named = /\s+(group|list)$/i.test(t);
  if (named) t = t.replace(/\s+(group|list)$/i, "").trim();
  return { text: tail ? `${t} ${tail}` : t, group: wrapped || named || t.split(/\s+/).length >= 2 };
}
type Line = { indent: number; bulleted: boolean; body: string };

const lineOf = (l: string): Line => ({
  indent: l.match(/^\s*/)![0].replace(/\t/g, "  ").length,
  bulleted: BULLET.test(l),
  body: l.replace(BULLET, "").trim(),
});

/**
 * Lines (or a comma list on one line) with the heading they sit under and the task they hang off.
 * A plain line with a list under it ("RTC Project", "FG Tablets:") is a heading, not a task.
 * A bulleted line with lines indented under it is a task, and the indented lines are its next steps.
 */
function items(text: string): Item[] | null {
  const raw = text.split(/\r?\n/).filter((l) => l.trim());
  if (!raw.length || raw.length > 40) return null;
  if (raw.length === 1) {
    const parts = raw[0].split(/\s*[;,]\s*|\s+and then\s+/i).filter((p) => p.trim());
    return (parts.length > 1 ? parts : [raw[0]]).map((p) => ({ text: p, context: null, parent: null }));
  }
  const lines = raw.map(lineOf);
  const out: Item[] = [];
  // "nested" headings own the indented lines under them; "list" headings ("FG Tablets:", or a plain
  // line followed by bullets) own the bullets after them, even at the same indent.
  let heading: { text: string; group: boolean; indent: number; kind: "nested" | "list" } | null = null;
  let stack: { indent: number; idx: number }[] = [];
  lines.forEach(({ indent, bulleted, body }, i) => {
    const next = lines[i + 1];
    if (heading && indent <= heading.indent && (heading.kind === "nested" || !bulleted)) heading = null;
    const colon = /:$/.test(body);
    const plainOverList = !bulleted && next && (next.indent > indent || (next.bulleted && next.indent >= indent));
    if (next && (colon || plainOverList)) {
      heading = { ...headingOf(body), indent, kind: next.indent > indent ? "nested" : "list" };
      stack = stack.filter((s) => s.indent < indent);
      return;
    }
    stack = stack.filter((s) => s.indent < indent);
    out.push({ text: body, context: heading?.text ?? null, group: heading?.group, parent: stack.at(-1)?.idx ?? null });
    stack.push({ indent, idx: out.length - 1 });
  });
  return out;
}

const keywordArea = (s: string): Area | null => AREA_WORDS.find(([, re]) => re.test(s))?.[0] ?? null;

/**
 * The area a heading's list is about: the heading's words (or where you usually file that name) count
 * double, each line once, and it takes two votes, so one odd line doesn't recolor the list.
 */
function groupAreas(list: Item[], learned?: (text: string) => Area | null, isProject?: (k: string) => boolean): Map<string, Area> {
  const votes = new Map<string, Map<Area, number>>();
  const add = (k: string, a: Area | null, n: number) => {
    if (!a) return;
    const m = votes.get(k) ?? new Map<Area, number>();
    m.set(a, (m.get(a) ?? 0) + n);
    votes.set(k, m);
  };
  for (const k of new Set(list.map((i) => i.context).filter((c): c is string => !!c))) add(k, (isProject?.(k) ? "work" : null) ?? keywordArea(k) ?? learned?.(k) ?? null, 2);
  for (const it of list) if (it.context) add(it.context, keywordArea(it.text), 1);
  const out = new Map<string, Area>();
  for (const [k, m] of votes) {
    const [area, n] = [...m].sort((x, y) => y[1] - x[1])[0];
    if (n >= 2) out.set(k, area);
  }
  return out;
}

/** One line's task: deadline, day, time, length, priority and "then …" / "… after" taken out of the words. */
function readLine(text: string, today: string) {
  let s = text;
  let waits = false;
  if (/^\s*(then|after that|afterwards),?\s+/i.test(s) || /\s+(after|afterwards|after that)\s*$/i.test(s)) {
    waits = true;
    s = s.replace(/^\s*(then|after that|afterwards),?\s+/i, "").replace(/\s+(after|afterwards|after that)\s*$/i, "");
  }
  let priority: 1 | 2 = 2;
  if (/!{1,3}\s*$|\b(asap|urgent|important)\b/i.test(s)) {
    priority = 1;
    s = s.replace(/!+\s*$/, " ").replace(/\b(asap|urgent|important)\b/i, " ");
  }
  const due = takeDue(s, today);
  const d = takeDay(due.s, today);
  const t = takeTime(d.s);
  const l = takeLength(t.s);
  return {
    base: tidy(l.s),
    waits,
    draft: {
      priority,
      duration_min: l.minutes,
      plan_date: d.date,
      start_at: t.start !== null ? ctToISO(d.date, t.start) : null,
      due_at: due.due ?? (t.due !== null ? ctToISO(d.date, t.due) : null),
    },
  };
}

/**
 * Tasks from a plain list, or null when the text should go to Claude instead
 * (long sentences, something that sounds like a memory, or nothing list-like).
 */
export function quickParse(
  text: string,
  today: string,
  learned?: (text: string) => Area | null,
  /** Your Work project names: a heading that matches one is that project. */
  projects: string[] = [],
): DraftTask[] | null {
  const list = items(text.trim());
  if (!list?.length) return null;
  if (list.some((i) => i.text.split(/\s+/).length > MAX_WORDS || STORY.test(i.text) || /[.?!]\s+\S/.test(i.text))) return null;
  const known = new Map(projects.map((n) => [projectKey(n), n]));
  const groups = groupAreas(list, learned, (k) => known.has(projectKey(k)));
  const out: DraftTask[] = [];
  // index in `list` -> what it became, so a step can take its task's area
  const made = new Map<number, { title: string; area: Area; known: boolean; ref: string }>();
  // the last task at each level, for "then …" / "… after": it waits on the one before it
  const lastAt = new Map<string, string>();
  // A heading that reads like a task becomes one, and its list becomes its steps (not Work: there it's the project).
  const headTask = new Map<string, { ref: string; area: Area; known: boolean } | null>();
  for (const [idx, it] of list.entries()) {
    if (it.context && it.group && !headTask.has(it.context)) {
      const ctx = it.context;
      const gArea = groups.get(ctx) ?? keywordArea(ctx) ?? learned?.(ctx) ?? null;
      const h = gArea === "work" || known.has(projectKey(ctx)) ? null : readLine(ctx, today);
      if (h?.base) {
        const ref = `h${idx}`;
        headTask.set(ctx, { ref, area: gArea ?? "personal", known: gArea !== null });
        out.push({ ...h.draft, title: h.base.slice(0, 200), area: gArea ?? "personal", notes: null, project: null, ref, parent_ref: null, after_ref: null });
      } else headTask.set(ctx, null);
    }
    const head = it.context ? headTask.get(it.context) : undefined;
    const line = readLine(it.text, today);
    const { base, waits, draft } = line;
    if (!base) continue;
    // "RTC Project" reads as "(RTC)" after a task (not needed when the heading is the task it's a step of)
    const tag = it.context && !head ? projectName(it.context) : null;
    const tagged = tag && !base.toLowerCase().includes(tag.toLowerCase()) ? `${base} (${tag})` : base;
    // Own words first, then the task it hangs under, then what the rest of its list is about.
    const parent = it.parent !== null ? made.get(it.parent) : head && it.parent === null ? { ...head, title: it.context! } : undefined;
    const own = keywordArea(base);
    const inherited = (parent?.known ? parent.area : null) ?? (it.context ? groups.get(it.context) : undefined) ?? null;
    const guess = own ?? inherited ?? learned?.(`${tagged} ${it.context ?? ""}`) ?? null;
    const area = guess ?? "personal";
    // A Work list's heading is its project (the one you already have by that name, or a new one),
    // so the title doesn't need it in brackets.
    const project = area === "work" && tag ? (known.get(projectKey(tag)) ?? tag) : null;
    const title = project ? base : tagged;
    const ref = `q${idx}`;
    const level = `${it.parent ?? ""}|${it.context ?? ""}`;
    const before = lastAt.get(level) ?? parent?.ref ?? null;
    made.set(idx, { title: base, area, known: guess !== null, ref });
    lastAt.set(level, ref);
    out.push({
      ...draft,
      title: title.slice(0, 200),
      area,
      notes: null,
      project,
      ref,
      parent_ref: parent?.ref ?? null,
      after_ref: waits ? before : null,
    });
  }
  return out.length ? out : null;
}
