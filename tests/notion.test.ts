import { describe, expect, it } from "vitest";
import { dueOnDay, isDayDeadline } from "@/lib/due";
import { ctDateOf } from "@/lib/time";
import {
  fieldsToProps,
  missingProps,
  notionWins,
  pageToFields,
  patchFromNotion,
  pushAction,
  sameFields,
  taskFromNotion,
  taskToFields,
  type NotionPage,
  type SyncTask,
} from "@/lib/notion";

const task = (p: Partial<SyncTask> = {}): SyncTask => ({
  id: "t1",
  title: "Write BRD",
  notes: null,
  area: "work",
  status: "todo",
  priority: 2,
  plan_date: "2026-12-15",
  due_at: null,
  notion_page_id: "pg1",
  updated_at: "2026-12-15T15:00:00.000Z",
  notion_synced_at: "2026-12-15T15:00:00.000Z",
  ...p,
});

const rt = (s: string) => (s ? [{ plain_text: s }] : []);
const page = (
  p: {
    title?: string;
    status?: string;
    priority?: string | null;
    due?: string | null;
    notes?: string;
    someday?: boolean;
    area?: string;
    edited?: string;
  } = {},
): NotionPage => ({
  id: "pg1",
  last_edited_time: p.edited ?? "2026-12-15T16:00:00.000Z",
  in_trash: false,
  properties: {
    Name: { type: "title", title: rt(p.title ?? "Write BRD") },
    Area: { type: "select", select: { name: p.area ?? "Work" } },
    Status: { type: "status", status: { name: p.status ?? "To Do" } },
    Priority: { type: "status", status: p.priority === null ? null : { name: p.priority ?? "Medium" } },
    Due: { type: "date", date: p.due === null ? null : { start: p.due ?? "2026-12-15", end: null } },
    Description: { type: "rich_text", rich_text: rt(p.notes ?? "") },
    "Smart List": { type: "select", select: p.someday ? { name: "Someday" } : null },
  },
});

describe("notion mapping", () => {
  it("maps a task out", () => {
    expect(taskToFields(task({ priority: 1, status: "doing", notes: " ask Sam " }))).toEqual({
      title: "Write BRD",
      status: "Doing",
      priority: "High",
      due: "2026-12-15",
      notes: "ask Sam",
      someday: false,
      project: null,
      parent: null,
    });
    expect(taskToFields(task({ due_at: "2026-12-18T23:00:00+00:00" })).due).toBe("2026-12-18T23:00:00.000Z");
    expect(taskToFields(task({ plan_date: null })).someday).toBe(true);
  });

  it("a day-only deadline goes to Notion as a plain date and comes back unchanged", () => {
    const t = task({ plan_date: "2026-12-16", due_at: dueOnDay("2026-12-18") });
    const f = taskToFields(t);
    expect(f.due).toBe("2026-12-18");
    expect(patchFromNotion(t, f, "2026-12-16T12:00:00Z")).toEqual({});
    // moved to another day in Notion: still a day deadline
    const p = patchFromNotion(t, { ...f, due: "2026-12-21" }, "2026-12-16T12:00:00Z");
    expect(isDayDeadline(p.due_at!)).toBe(true);
    expect(ctDateOf(p.due_at!)).toBe("2026-12-21");
  });

  it("builds properties, skipping fields the database lacks", () => {
    const props = fieldsToProps(taskToFields(task({ notes: "x".repeat(4500) }))) as Record<string, { rich_text?: unknown[] }>;
    expect(props.Area).toEqual({ select: { name: "Work" } });
    expect(props.Due).toEqual({ date: { start: "2026-12-15" } });
    expect(props.Description.rich_text).toHaveLength(3);
    const bare = fieldsToProps(taskToFields(task({ plan_date: null })), new Set());
    expect(Object.keys(bare).sort()).toEqual(["Area", "Due", "Name", "Status"]);
    expect(bare.Due).toEqual({ date: null });
  });

  it("sends and reads the project link", () => {
    const f = taskToFields(task({}), "1A2B-3C");
    expect(f.project).toBe("1a2b3c");
    expect((fieldsToProps(f) as Record<string, unknown>).Project).toEqual({ relation: [{ id: "1a2b3c" }] });
    expect((fieldsToProps(taskToFields(task({}))) as Record<string, unknown>).Project).toEqual({ relation: [] });
    const p = page({});
    p.properties.Project = { type: "relation", relation: [{ id: "1A2B-3C" }] };
    expect(pageToFields(p).project).toBe("1a2b3c");
    expect(sameFields(f, pageToFields(p))).toBe(true);
    expect(sameFields(taskToFields(task({})), pageToFields(p))).toBe(false);
  });

  it("sends and reads the Parent Task link", () => {
    const f = taskToFields(task({}), null, "AB-CD");
    expect((fieldsToProps(f) as Record<string, unknown>)["Parent Task"]).toEqual({ relation: [{ id: "abcd" }] });
    const p = page({});
    p.properties["Parent Task"] = { type: "relation", relation: [{ id: "ab-cd" }] };
    expect(sameFields(f, pageToFields(p))).toBe(true);
    expect(sameFields(taskToFields(task({})), pageToFields(p))).toBe(false);
    const bare = fieldsToProps(f, new Set());
    expect("Parent Task" in bare).toBe(false);
  });

  it("reads a page back to the same fields (no echo)", () => {
    const t = task({ priority: 1, notes: "ask Sam" });
    expect(sameFields(taskToFields(t), pageToFields(page({ priority: "High", notes: "ask Sam" })))).toBe(true);
    const timed = task({ due_at: "2026-12-18T23:00:00.000Z" });
    expect(sameFields(taskToFields(timed), pageToFields(page({ due: "2026-12-18T17:00:00.000-06:00" })))).toBe(true);
  });

  it("patches only what changed in Notion", () => {
    const now = "2026-12-15T16:00:00.000Z";
    expect(patchFromNotion(task(), pageToFields(page({ title: "Write BRD v2", status: "Done" })), now)).toEqual({
      title: "Write BRD v2",
      status: "done",
      completed_at: now,
    });
    expect(patchFromNotion(task(), pageToFields(page({ due: "2026-12-17" })), now)).toEqual({ plan_date: "2026-12-17" });
    expect(patchFromNotion(task(), pageToFields(page({ due: null, someday: true })), now)).toEqual({ plan_date: null });
    // A deadline moved to another day keeps its time of day (5pm CT).
    const dl = task({ plan_date: "2026-12-15", due_at: "2026-12-18T23:00:00.000Z" });
    expect(patchFromNotion(dl, pageToFields(page({ due: "2026-12-19" })), now)).toEqual({
      due_at: "2026-12-19T23:00:00.000Z",
      plan_date: "2026-12-15",
    });
    expect(patchFromNotion(dl, pageToFields(page({ due: "2026-12-12" })), now)).toEqual({
      due_at: "2026-12-12T23:00:00.000Z",
      plan_date: "2026-12-12",
    });
    // A dropped task doesn't come back to life just because Notion still says To Do.
    expect(patchFromNotion(task({ status: "dropped" }), pageToFields(page()), now)).toEqual({});
  });

  it("makes tasks from new Notion pages", () => {
    const now = "2026-12-15T16:00:00.000Z";
    expect(taskFromNotion(pageToFields(page({ due: null })), "2026-12-15", now)).toMatchObject({
      plan_date: "2026-12-15",
      area: "work",
      source: "notion",
    });
    expect(taskFromNotion(pageToFields(page({ due: null, someday: true })), "2026-12-15", now).plan_date).toBeNull();
    expect(taskFromNotion(pageToFields(page({ due: "2026-12-01" })), "2026-12-15", now).plan_date).toBe("2026-12-15");
    expect(taskFromNotion(pageToFields(page({ due: "2026-12-20T15:00:00.000Z", priority: "Low" })), "2026-12-15", now)).toMatchObject({
      plan_date: "2026-12-20",
      due_at: "2026-12-20T15:00:00.000Z",
      priority: 3,
    });
  });

  it("decides what to push", () => {
    expect(pushAction(task({ notion_page_id: null }))).toBe("create");
    expect(pushAction(task({ notion_page_id: null, area: "personal" }))).toBe("skip");
    expect(pushAction(task({ notion_page_id: null, status: "done" }))).toBe("skip");
    expect(pushAction(task())).toBe("skip");
    expect(pushAction(task({ updated_at: "2026-12-15T15:05:00.000Z" }))).toBe("update");
    expect(pushAction(task({ updated_at: "2026-12-15T15:05:00.000Z", status: "dropped" }))).toBe("trash");
    expect(pushAction(task({ updated_at: "2026-12-15T15:05:00.000Z", area: "money" }))).toBe("trash");
  });

  it("latest edit wins a conflict", () => {
    const pending = task({ updated_at: "2026-12-15T15:30:00.000Z" });
    expect(notionWins(task(), "2026-12-15T15:10:00.000Z")).toBe(true);
    expect(notionWins(pending, "2026-12-15T15:20:00.000Z")).toBe(false);
    expect(notionWins(pending, "2026-12-15T15:40:00.000Z")).toBe(true);
  });

  it("checks the database has what the sync needs", () => {
    expect(missingProps({ Name: { type: "title" }, Area: { type: "select" }, Status: { type: "status" }, Due: { type: "date" } })).toEqual(
      [],
    );
    expect(missingProps({ Name: { type: "title" }, Status: { type: "select" } })).toEqual([
      "Area (select)",
      "Status (status)",
      "Due (date)",
    ]);
  });
});
