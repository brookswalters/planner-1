// Work + Career: wins, on-call log, BA notebook, learning. Pure helpers shared by the page,
// the shutdown flow and tests. Work data stays in Supabase; only résumé bullets (on request) go to Claude.
import { addDays, prettyDate, weekdayIndex } from "./time";

export const WIN_TAGS = ["ticket", "report", "ERP", "on-call", "project", "people"] as const;
export type WinTag = (typeof WIN_TAGS)[number];
export const SYSTEMS = ["M2K", "WMS", "SSRS", "KACE", "other"] as const;
export type OncallSystem = (typeof SYSTEMS)[number];
export type BaKind = "requirement" | "decision" | "question" | "stakeholder";

export type WorkSettings = {
  user_id: string;
  manager: string | null;
  last_one_on_one: string | null;
  work_page_url: string | null;
  one_on_one_url: string | null;
  meeting_notes_url: string | null;
  job_hunt_url: string | null;
};
export type Win = { id: string; day: string; text: string; tags: WinTag[]; created_at: string };
export type Incident = {
  id: string;
  happened_on: string;
  system: OncallSystem;
  system_other: string | null;
  symptom: string;
  root_cause: string | null;
  fix: string | null;
  minutes: number | null;
};
export type BaProject = { id: string; name: string; notes_url: string | null; active: boolean; created_at: string };
export type BaItem = {
  id: string;
  project_id: string;
  kind: BaKind;
  title: string;
  details: string | null;
  who: string | null;
  on_date: string | null;
  status: string;
  sort: number;
  created_at: string;
};
export type Skill = {
  id: string;
  name: string;
  why: string | null;
  weekday: number;
  minutes: number;
  status: "active" | "paused" | "done";
  sort: number;
};
export type SkillStep = { id: string; skill_id: string; title: string; done_on: string | null; sort: number };
export type ResumeBullet = { id: string; text: string; win_ids: string[]; created_at: string };

/** Monday–Friday: the shutdown flow asks for a win on these days. */
export const isWorkday = (day: string) => weekdayIndex(day) < 5;

export const systemLabel = (i: Pick<Incident, "system" | "system_other">) =>
  i.system === "other" ? i.system_other?.trim() || "Other" : i.system;

/** "45 min", "2 h", "1 h 30 min". */
export function minutesLabel(m: number | null | undefined): string {
  if (!m) return "";
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

const byDay = (a: Win, b: Win) => a.day.localeCompare(b.day) || a.created_at.localeCompare(b.created_at);

/** Wins after the last 1:1 (all of them if there's never been one), oldest first. */
export function winsSince(wins: Win[], last: string | null): Win[] {
  return wins.filter((w) => !last || w.day > last).sort(byDay);
}

const tagSuffix = (w: Win) => (w.tags.length ? ` [${w.tags.join(", ")}]` : "");
const shortDay = (day: string) => prettyDate(day, "0000-01-01"); // always "Mon, Dec 14" style

/** The text copied for a 1:1: wins since the last one, then on-call fixes in the same stretch. */
export function oneOnOneText(wins: Win[], incidents: Incident[], last: string | null, manager: string | null): string {
  const w = winsSince(wins, last);
  const inc = incidents.filter((i) => !last || i.happened_on > last).sort((a, b) => a.happened_on.localeCompare(b.happened_on));
  const head = `Wins since ${last ? `my last 1:1 (${shortDay(last)})` : "I started logging"}${manager ? ` · for ${manager}` : ""}`;
  const lines = [head, ""];
  if (!w.length) lines.push("- (none logged)");
  for (const x of w) lines.push(`- ${shortDay(x.day)}: ${x.text}${tagSuffix(x)}`);
  if (inc.length) {
    lines.push("", `On-call (${inc.length}):`);
    for (const i of inc) {
      const t = minutesLabel(i.minutes);
      lines.push(`- ${shortDay(i.happened_on)} · ${systemLabel(i)}: ${i.symptom}${i.fix ? ` → ${i.fix}` : ""}${t ? ` (${t})` : ""}`);
    }
  }
  return lines.join("\n");
}

export type Period = { label: string; from: string; to: string };

/** The quarter containing `day`, the one before it, and the year so far (and last year). */
export function reviewPeriods(day: string): Period[] {
  const y = Number(day.slice(0, 4));
  const q = Math.floor((Number(day.slice(5, 7)) - 1) / 3);
  const quarter = (yy: number, qq: number): Period => {
    const m = qq * 3 + 1;
    const from = `${yy}-${String(m).padStart(2, "0")}-01`;
    const next = qq === 3 ? `${yy + 1}-01-01` : `${yy}-${String(m + 3).padStart(2, "0")}-01`;
    return { label: `Q${qq + 1} ${yy}`, from, to: addDays(next, -1) };
  };
  return [
    quarter(y, q),
    q === 0 ? quarter(y - 1, 3) : quarter(y, q - 1),
    { label: `${y}`, from: `${y}-01-01`, to: `${y}-12-31` },
    { label: `${y - 1}`, from: `${y - 1}-01-01`, to: `${y - 1}-12-31` },
  ];
}

/** Wins in a period, grouped by tag (in WIN_TAGS order; a win with two tags shows under both; untagged last). */
export function groupByTag(wins: Win[], p: Period): { tag: string; wins: Win[] }[] {
  const inside = wins.filter((w) => w.day >= p.from && w.day <= p.to).sort(byDay);
  const groups: { tag: string; wins: Win[] }[] = WIN_TAGS.map((t) => ({
    tag: t as string,
    wins: inside.filter((w) => w.tags.includes(t)),
  }));
  groups.push({ tag: "other", wins: inside.filter((w) => w.tags.length === 0) });
  return groups.filter((g) => g.wins.length);
}

const TAG_TITLE: Record<string, string> = {
  ticket: "Tickets",
  report: "Reports",
  ERP: "ERP",
  "on-call": "On-call",
  project: "Projects",
  people: "People",
  other: "Other",
};
export const tagTitle = (t: string) => TAG_TITLE[t] ?? t;

/** A review-time summary: counts, then each tag's wins. */
export function reviewText(wins: Win[], incidents: Incident[], p: Period): string {
  const inside = wins.filter((w) => w.day >= p.from && w.day <= p.to);
  const inc = incidents.filter((i) => i.happened_on >= p.from && i.happened_on <= p.to);
  const mins = inc.reduce((s, i) => s + (i.minutes ?? 0), 0);
  const lines = [`${p.label}: ${inside.length} win${inside.length === 1 ? "" : "s"}`];
  if (inc.length) lines[0] += `, ${inc.length} on-call fix${inc.length === 1 ? "" : "es"}${mins ? ` (${minutesLabel(mins)} total)` : ""}`;
  for (const g of groupByTag(wins, p)) {
    lines.push("", `${tagTitle(g.tag)} (${g.wins.length})`);
    for (const w of g.wins) lines.push(`- ${w.text}`);
  }
  if (inc.length) {
    const bySys = new Map<string, number>();
    for (const i of inc) bySys.set(systemLabel(i), (bySys.get(systemLabel(i)) ?? 0) + 1);
    lines.push("", `On-call by system: ${[...bySys].map(([s, n]) => `${s} ${n}`).join(", ")}`);
  }
  return lines.join("\n");
}

/** Stats for the on-call log header. */
export function oncallStats(incidents: Incident[], from: string) {
  const recent = incidents.filter((i) => i.happened_on >= from);
  const timed = recent.filter((i) => i.minutes);
  const avg = timed.length ? Math.round(timed.reduce((s, i) => s + (i.minutes ?? 0), 0) / timed.length) : null;
  const bySys = new Map<string, number>();
  for (const i of recent) bySys.set(systemLabel(i), (bySys.get(systemLabel(i)) ?? 0) + 1);
  const top = [...bySys].sort((a, b) => b[1] - a[1])[0] ?? null;
  return { count: recent.length, avgMinutes: avg, top: top ? { system: top[0], count: top[1] } : null };
}

/** Plain local search for the on-call list (the database does the ranked "Seen this before?" search). */
export function matchIncident(i: Incident, q: string): boolean {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [systemLabel(i), i.symptom, i.root_cause, i.fix].join(" ").toLowerCase();
  return words.every((w) => hay.includes(w));
}

export const BA_SECTIONS: { kind: BaKind; title: string; statuses: string[]; whoLabel: string; dateLabel: string | null }[] = [
  {
    kind: "question",
    title: "Open questions",
    statuses: ["open", "asked", "answered", "dropped"],
    whoLabel: "Ask whom",
    dateLabel: "Answered on",
  },
  { kind: "decision", title: "Decisions", statuses: ["agreed", "dropped"], whoLabel: "Decided by", dateLabel: "Decided on" },
  {
    kind: "requirement",
    title: "Requirements",
    statuses: ["proposed", "agreed", "done", "dropped"],
    whoLabel: "Asked for by",
    dateLabel: null,
  },
  { kind: "stakeholder", title: "Stakeholders", statuses: ["active"], whoLabel: "Department", dateLabel: null },
];
export const defaultStatus = (k: BaKind) => BA_SECTIONS.find((s) => s.kind === k)!.statuses[0];

/** The task an open question becomes. */
export const questionTaskTitle = (q: Pick<BaItem, "title" | "who">) =>
  `${q.who?.trim() ? `Ask ${q.who.trim()}: ` : "Find out: "}${q.title.trim()}`.slice(0, 200);

/** A skill's progress: done steps / all steps, and the next one. */
export function skillProgress(steps: SkillStep[]) {
  const sorted = [...steps].sort((a, b) => a.sort - b.sort);
  const done = sorted.filter((s) => s.done_on).length;
  return { done, total: sorted.length, next: sorted.find((s) => !s.done_on) ?? null };
}

/** How project names are matched: "RTC Project", "rtc" and "RTC proj." are the same project. */
export const projectKey = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/[.\s]+$/, "")
    .replace(/\s+(project|proj)$/, "")
    .replace(/\s+/g, " ");
/** The name to show: what you typed, minus a trailing "Project". */
export const projectName = (name: string) => name.trim().replace(/\s+(project|proj)\.?$/i, "").trim() || name.trim();

// ---- Week recap ----------------------------------------------------------------------------------

export type WeekRecapSrc = {
  label: string; // "Week of Dec 14"
  done: { title: string; project: string | null }[];
  wins: { text: string }[];
  openActions: { title: string; meeting: string | null }[];
  meetings: { title: string; count: number }[];
  oncall: number;
};

/** A plain status update for one work week: finished, wins, meetings, still open. Built on the device. */
export function weekRecapText(r: WeekRecapSrc): string {
  const lines = [`${r.label}`];
  const count = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
  lines.push(
    [count(r.done.length, "task"), "done", r.meetings.length ? `· ${count(r.meetings.reduce((s, m) => s + m.count, 0), "meeting")}` : "", r.oncall ? `· ${count(r.oncall, "on-call fix", "on-call fixes")}` : ""]
      .filter(Boolean)
      .join(" "),
  );
  if (r.done.length) {
    lines.push("", "Done");
    const byProject = new Map<string, string[]>();
    for (const t of r.done) byProject.set(t.project ?? "", [...(byProject.get(t.project ?? "") ?? []), t.title]);
    const keys = [...byProject.keys()].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)));
    for (const k of keys) {
      if (k) lines.push(`${k}:`);
      for (const t of byProject.get(k)!) lines.push(`${k ? "  " : ""}- ${t}`);
    }
  }
  if (r.wins.length) {
    lines.push("", "Wins");
    for (const w of r.wins) lines.push(`- ${w.text}`);
  }
  if (r.meetings.length) {
    lines.push("", "Meetings");
    for (const m of r.meetings) lines.push(`- ${m.title}${m.count > 1 ? ` (×${m.count})` : ""}`);
  }
  if (r.openActions.length) {
    lines.push("", "Still open");
    for (const a of r.openActions) lines.push(`- ${a.title}${a.meeting ? ` (from ${a.meeting})` : ""}`);
  }
  return lines.join("\n");
}

const winKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Work tasks finished lately that could be wins: not already logged as one and not waved off. Newest first, up to 5. */
export function winSuggestions<T extends { id: string; title: string; completed_at: string }>(done: T[], wins: Pick<Win, "text">[], dismissed: string[]): T[] {
  const logged = wins.map((w) => winKey(w.text));
  const no = new Set(dismissed);
  return done
    .filter((t) => {
      const k = winKey(t.title);
      return k.length >= 3 && !no.has(t.id) && !logged.some((w) => w.includes(k));
    })
    .sort((a, b) => b.completed_at.localeCompare(a.completed_at))
    .slice(0, 5);
}
