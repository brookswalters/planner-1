// Notion ↔ planner task mapping for the Work-only sync (pure; the server side is lib/notion-server.ts).
// Notion "Tasks [UT]" fields: Name (title), Area (select), Status (status: To Do | Doing | Done),
// Priority (status: High | Medium | Low), Due (date), Description (text), Smart List (select: Someday),
// Project (relation to the Projects database; a Work project in the app), Parent Task (relation to
// the same database: a step of another task).
import { isDayDeadline } from "@/lib/due";
import { ctDateOf, ctMinutesOf, ctToISO } from "@/lib/time";
import type { Task, TaskStatus } from "@/lib/types";

export const NOTION_AREA = "Work";
export const REQUIRED_PROPS: Record<string, string> = { Name: "title", Area: "select", Status: "status", Due: "date" };
export const OPTIONAL_PROPS: Record<string, string> = { Priority: "status", Description: "rich_text", "Smart List": "select", Project: "relation", "Parent Task": "relation" };

export type SyncTask = Pick<
  Task,
  "id" | "title" | "notes" | "area" | "status" | "priority" | "plan_date" | "due_at" | "notion_page_id" | "updated_at" | "project_id" | "parent_id"
> & {
  notion_synced_at: string | null;
};

/** What a task looks like in Notion terms; compared field by field to see what changed where. */
export type NotionFields = {
  title: string;
  status: "To Do" | "Doing" | "Done";
  priority: "High" | "Medium" | "Low";
  /** "YYYY-MM-DD" for a day, or an ISO instant (ms precision, UTC) for a date with a time. Null when empty. */
  due: string | null;
  notes: string;
  someday: boolean;
  /** The Notion page of the task's project, or null. */
  project: string | null;
  /** The Notion page of the task this is a step of, or null. */
  parent: string | null;
};

const STATUS_OUT: Record<TaskStatus, NotionFields["status"]> = { todo: "To Do", doing: "Doing", done: "Done", dropped: "To Do" };
const STATUS_IN: Record<string, TaskStatus> = { "To Do": "todo", Doing: "doing", Done: "done" };
const PRIORITY_OUT: Record<number, NotionFields["priority"]> = { 1: "High", 2: "Medium", 3: "Low" };
const PRIORITY_IN: Record<string, number> = { High: 1, Medium: 2, Low: 3 };

const MAX_TEXT = 2000; // Notion's limit per text object

export const normInstant = (s: string) => new Date(s).toISOString();
/** Notion ids come with or without dashes. */
export const normId = (id: string) => id.replace(/-/g, "").toLowerCase();

/** projectPage: the Notion page of the task's project, when it has one that's linked. */
export function taskToFields(
  t: Pick<Task, "title" | "notes" | "status" | "priority" | "plan_date" | "due_at">,
  projectPage: string | null = null,
  parentPage: string | null = null,
): NotionFields {
  return {
    title: t.title.trim(),
    status: STATUS_OUT[t.status],
    priority: PRIORITY_OUT[t.priority ?? 2] ?? "Medium",
    // a day-only deadline ("by Friday") goes over as a plain date
    due: t.due_at ? (isDayDeadline(t.due_at) ? ctDateOf(t.due_at) : normInstant(t.due_at)) : (t.plan_date ?? null),
    notes: (t.notes ?? "").trim(),
    someday: !t.plan_date && !t.due_at && t.status !== "done",
    project: projectPage ? normId(projectPage) : null,
    parent: parentPage ? normId(parentPage) : null,
  };
}

/** The properties payload for a create or update. Leaves out optional fields the database doesn't have. */
export function fieldsToProps(f: NotionFields, has: Set<string> = new Set(Object.keys(OPTIONAL_PROPS))) {
  const chunks: { text: { content: string } }[] = [];
  for (let i = 0; i < Math.min(f.notes.length, MAX_TEXT * 5); i += MAX_TEXT)
    chunks.push({ text: { content: f.notes.slice(i, i + MAX_TEXT) } });
  const props: Record<string, unknown> = {
    Name: { title: [{ text: { content: f.title.slice(0, MAX_TEXT) } }] },
    Area: { select: { name: NOTION_AREA } },
    Status: { status: { name: f.status } },
    Due: { date: f.due ? { start: f.due } : null },
  };
  if (has.has("Priority")) props.Priority = { status: { name: f.priority } };
  if (has.has("Description")) props.Description = { rich_text: chunks };
  if (has.has("Smart List")) props["Smart List"] = { select: f.someday ? { name: "Someday" } : null };
  if (has.has("Project")) props.Project = { relation: f.project ? [{ id: f.project }] : [] };
  if (has.has("Parent Task")) props["Parent Task"] = { relation: f.parent ? [{ id: f.parent }] : [] };
  return props;
}

type Prop = { type: string; [k: string]: unknown };
type RichText = { plain_text?: string; text?: { content?: string } }[];
const plain = (rt: unknown) => ((rt as RichText | undefined) ?? []).map((r) => r.plain_text ?? r.text?.content ?? "").join("");
const optName = (p: Prop | undefined, key: string) => (p?.[key] as { name?: string } | null | undefined)?.name ?? null;

export type NotionPage = {
  id: string;
  last_edited_time: string;
  in_trash?: boolean;
  archived?: boolean;
  url?: string;
  properties: Record<string, Prop>;
};

export const pageTrashed = (p: NotionPage) => !!(p.in_trash || p.archived);
export const pageArea = (p: NotionPage) => optName(p.properties.Area, "select");

/** A Notion page in the same terms as taskToFields. Unknown status/priority names read as To Do / Medium. */
export function pageToFields(p: NotionPage): NotionFields {
  const pr = p.properties;
  const statusName = optName(pr.Status, "status");
  const prio = optName(pr.Priority, "status");
  const date = pr.Due?.date as { start?: string | null } | null | undefined;
  const start = date?.start ?? null;
  return {
    title: plain(pr.Name?.title).trim(),
    status: statusName === "Doing" || statusName === "Done" ? statusName : "To Do",
    priority: prio === "High" || prio === "Low" ? prio : "Medium",
    due: start ? (start.includes("T") ? normInstant(start) : start.slice(0, 10)) : null,
    notes: plain(pr.Description?.rich_text).trim(),
    someday: optName(pr["Smart List"], "select") === "Someday",
    project: pageProject(p),
    parent: pageParent(p),
  };
}

/** The task a Notion task is a step of (normalized id), or null. */
export function pageParent(p: NotionPage): string | null {
  const rel = p.properties["Parent Task"]?.relation as { id: string }[] | undefined;
  return rel?.length ? normId(rel[0].id) : null;
}

/** The first project a Notion task is linked to (normalized id), or null. */
export function pageProject(p: NotionPage): string | null {
  const rel = p.properties.Project?.relation as { id: string }[] | undefined;
  return rel?.length ? normId(rel[0].id) : null;
}

export const sameFields = (a: NotionFields, b: NotionFields) =>
  a.title === b.title &&
  a.status === b.status &&
  a.priority === b.priority &&
  a.due === b.due &&
  a.notes === b.notes &&
  a.someday === b.someday &&
  a.project === b.project &&
  a.parent === b.parent;

type TaskPatch = Partial<Pick<Task, "title" | "notes" | "status" | "priority" | "plan_date" | "due_at" | "completed_at">>;

/**
 * The task changes that bring a task in line with what was edited in Notion. Only fields that differ
 * are touched, so a lossy mapping (a planned day before a deadline, a dropped task) is left alone.
 */
export function patchFromNotion(
  t: Pick<Task, "title" | "notes" | "status" | "priority" | "plan_date" | "due_at">,
  page: NotionFields,
  nowISO: string,
): TaskPatch {
  const mine = taskToFields(t);
  const patch: TaskPatch = {};
  if (page.title && page.title !== mine.title) patch.title = page.title.slice(0, 500);
  if (page.notes !== mine.notes) patch.notes = page.notes || null;
  if (page.priority !== mine.priority) patch.priority = PRIORITY_IN[page.priority];
  if (page.status !== mine.status && !(t.status === "dropped" && page.status === "To Do")) {
    patch.status = STATUS_IN[page.status];
    patch.completed_at = patch.status === "done" ? nowISO : null;
  }
  if (page.due !== mine.due) Object.assign(patch, dueFromNotion(t, page.due));
  return patch;
}

/** How a changed Notion Due lands on a task. */
function dueFromNotion(t: Pick<Task, "plan_date" | "due_at">, due: string | null): TaskPatch {
  if (!due) return t.due_at ? { due_at: null } : { plan_date: null };
  if (due.includes("T")) {
    const day = ctDateOf(due);
    return { due_at: due, plan_date: !t.plan_date || t.plan_date > day ? day : t.plan_date };
  }
  if (t.due_at) {
    // A deadline moved to another day in Notion: keep its time of day.
    const at = ctToISO(due, ctMinutesOf(t.due_at));
    return { due_at: at, plan_date: !t.plan_date || t.plan_date > due ? due : t.plan_date };
  }
  return { plan_date: due };
}

/** A new task for a Work page first seen in Notion. No date and not Someday lands on today, so it's seen. */
export function taskFromNotion(page: NotionFields, today: string, nowISO: string) {
  const status = STATUS_IN[page.status];
  const base = {
    title: (page.title || "Untitled").slice(0, 500),
    notes: page.notes || null,
    area: "work" as const,
    status,
    priority: PRIORITY_IN[page.priority],
    source: "notion",
  };
  const completed_at = status === "done" ? nowISO : null;
  if (!page.due) return { ...base, plan_date: page.someday ? null : today, due_at: null, completed_at };
  if (page.due.includes("T")) {
    const day = ctDateOf(page.due);
    return { ...base, plan_date: day < today && status !== "done" ? today : day, due_at: page.due, completed_at };
  }
  return { ...base, plan_date: page.due < today && status !== "done" ? today : page.due, due_at: null, completed_at };
}

/** What the push should do with a task. */
export function pushAction(t: SyncTask): "create" | "update" | "trash" | "skip" {
  const pending = !t.notion_synced_at || t.updated_at > t.notion_synced_at;
  if (!t.notion_page_id) return t.area === "work" && (t.status === "todo" || t.status === "doing") ? "create" : "skip";
  if (!pending) return "skip";
  if (t.area !== "work" || t.status === "dropped") return "trash";
  return "update";
}

/**
 * Both sides changed since the last sync: the later edit wins (the app's updated_at vs Notion's
 * last_edited_time, which Notion rounds down to the minute).
 */
export function notionWins(t: SyncTask, pageEdited: string) {
  const pending = !t.notion_synced_at || t.updated_at > t.notion_synced_at;
  return !pending || new Date(pageEdited).getTime() >= new Date(t.updated_at).getTime();
}

/** Does a data source have the fields the sync needs? Returns the missing ones ("Area (select)"). */
export function missingProps(props: Record<string, { type: string }>) {
  return Object.entries(REQUIRED_PROPS)
    .filter(([name, type]) => props[name]?.type !== type)
    .map(([name, type]) => `${name} (${type})`);
}
