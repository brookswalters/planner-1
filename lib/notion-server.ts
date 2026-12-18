import "server-only";
import { APIResponseError, Client, isFullDataSource, isFullPage } from "@notionhq/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  NOTION_AREA,
  OPTIONAL_PROPS,
  fieldsToProps,
  missingProps,
  normId,
  notionWins,
  pageArea,
  pageParent,
  pageToFields,
  pageTrashed,
  patchFromNotion,
  pushAction,
  sameFields,
  taskFromNotion,
  taskToFields,
  type NotionPage,
  type SyncTask,
} from "@/lib/notion";
import { syncActionItems } from "@/lib/notion-actions";
import { todayCT } from "@/lib/time";
import { projectKey, projectName } from "@/lib/work";

// Work-only task sync with one Notion database, using the NOTION_TOKEN internal integration.
// Pushes every minute (cron), pulls every 15 minutes, and does a full check once a day.

export const notionConfigured = () => !!process.env.NOTION_TOKEN;

export function notionClient() {
  return new Client({ auth: process.env.NOTION_TOKEN, baseUrl: process.env.NOTION_BASE || undefined, timeoutMs: 20_000 });
}

export type Settings = {
  user_id: string;
  enabled: boolean;
  data_source_id: string | null;
  data_source_name: string | null;
  last_push_at: string | null;
  last_pull_at: string | null;
  last_full_pull_at: string | null;
  pushed: number;
  pulled: number;
};

const PUSH_LIMIT = 40;
const PULL_EVERY_MS = 15 * 60_000;
const FULL_EVERY_MS = 24 * 60 * 60_000;
const COLS = "id, title, notes, area, status, priority, plan_date, due_at, notion_page_id, updated_at, notion_synced_at, project_id, parent_id";

const title = (rt: { plain_text?: string }[] | undefined) => (rt ?? []).map((r) => r.plain_text ?? "").join("") || "Untitled";

export function notionError(err: unknown): string {
  if (APIResponseError.isAPIResponseError(err)) {
    if (err.code === "unauthorized") return "Notion turned down the token. Check NOTION_TOKEN in Vercel.";
    if (err.code === "object_not_found" || err.code === "restricted_resource")
      return "Notion can't find the database. Open it in Notion → ⋯ → Connections and add Life Hub.";
    return `Notion: ${err.message}`;
  }
  return err instanceof Error ? err.message : "Notion sync failed.";
}
const notFound = (err: unknown) => APIResponseError.isAPIResponseError(err) && err.code === "object_not_found";
const archivedErr = (err: unknown) =>
  APIResponseError.isAPIResponseError(err) && err.code === "validation_error" && /archived|trash/i.test(err.message);

/** Data sources shared with the integration, with any fields the sync needs that are missing. */
export async function findDataSources(notion = notionClient()) {
  const res = await notion.search({ filter: { property: "object", value: "data_source" }, page_size: 50 });
  const out: { id: string; name: string; missing: string[] }[] = [];
  for (const r of res.results) {
    if (r.object !== "data_source") continue;
    const ds = isFullDataSource(r) ? r : await notion.dataSources.retrieve({ data_source_id: r.id });
    if (!isFullDataSource(ds)) continue;
    out.push({ id: ds.id, name: title(ds.title), missing: missingProps(ds.properties as Record<string, { type: string }>) });
  }
  return out.sort((a, b) => a.missing.length - b.missing.length || a.name.localeCompare(b.name));
}

export async function describeDataSource(notion: Client, id: string) {
  const ds = await notion.dataSources.retrieve({ data_source_id: id });
  if (!isFullDataSource(ds)) throw new Error("Notion didn't return the database's fields.");
  const props = ds.properties as Record<string, { type: string; relation?: { data_source_id?: string } }>;
  const optional = new Set(
    Object.entries(OPTIONAL_PROPS)
      .filter(([n, t]) => props[n]?.type === t)
      .map(([n]) => n),
  );
  // Projects sync only when the Projects database is shared with the integration too.
  let projects: ProjectsDb | null = null;
  const pid = props.Project?.relation?.data_source_id;
  if (optional.has("Project") && pid) {
    try {
      const pds = await notion.dataSources.retrieve({ data_source_id: pid });
      const pprops = (isFullDataSource(pds) ? pds.properties : {}) as Record<string, { type: string }>;
      const titleProp = Object.entries(pprops).find(([, v]) => v.type === "title")?.[0];
      if (titleProp)
        projects = { id: pid, name: isFullDataSource(pds) ? title(pds.title) : "Projects", titleProp, hasStatus: pprops.Status?.type === "status" };
    } catch (err) {
      if (!notFound(err) && !(APIResponseError.isAPIResponseError(err) && err.code === "restricted_resource")) throw err;
    }
  }
  const projectsNotShared = optional.has("Project") && !!pid && !projects; // there, but not connected to the integration
  if (!projects) optional.delete("Project");
  return { id: ds.id, name: title(ds.title), missing: missingProps(props), optional, projects, projectsNotShared };
}

type ProjectsDb = { id: string; name: string; titleProp: string; hasStatus: boolean };
type LocalProject = { id: string; name: string; notion_page_id: string | null; active?: boolean };
/** A Notion project with one of these statuses is finished: it goes to "past projects" in Work. */
const FINISHED = /^(done|complete(d)?|finished|archived?|cancel(l)?ed|closed)$/i;

/** Work projects <-> Notion Projects pages, matched by link first, then by name; made on either side when missing. */
export class ProjectLinks {
  private byId = new Map<string, LocalProject>();
  private byPage = new Map<string, LocalProject>();
  private byKey = new Map<string, LocalProject>();
  constructor(
    private admin: Admin,
    private notion: Client,
    private userId: string,
    private db: ProjectsDb | null,
  ) {}

  async load() {
    if (!this.db) return this;
    const { data } = await this.admin.from("ba_projects").select("id, name, notion_page_id, active").eq("user_id", this.userId);
    for (const p of (data ?? []) as LocalProject[]) this.remember(p);
    return this;
  }
  private remember(p: LocalProject) {
    this.byId.set(p.id, p);
    if (p.notion_page_id) this.byPage.set(normId(p.notion_page_id), p);
    if (!this.byKey.has(projectKey(p.name))) this.byKey.set(projectKey(p.name), p);
  }

  /**
   * Every project in the Notion Projects database comes over to Work: new ones are added (or matched by
   * name), and a rename or a Done status in Notion follows. `since` limits it to recent edits.
   * Returns how many projects changed here.
   */
  async pullAll(since: string | null): Promise<number> {
    if (!this.db) return 0;
    const pages: NotionPage[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < 5; i++) {
      const res = await this.notion.dataSources.query({
        data_source_id: this.db.id,
        ...(since ? { filter: { timestamp: "last_edited_time", last_edited_time: { on_or_after: since } } as never } : {}),
        start_cursor: cursor,
        page_size: 100,
      });
      for (const r of res.results) if (isFullPage(r as never) && !pageTrashed(r as unknown as NotionPage)) pages.push(r as unknown as NotionPage);
      if (!res.has_more || !res.next_cursor) break;
      cursor = res.next_cursor;
    }
    let changed = 0;
    for (const page of pages) {
      const name = this.pageTitle(page).slice(0, 120).trim();
      if (!name || name === "Untitled") continue;
      const id = normId(page.id);
      const status = this.db.hasStatus ? ((page.properties.Status?.status as { name?: string } | null)?.name ?? "") : "";
      const active = !FINISHED.test(status.trim());
      let p = this.byPage.get(id);
      if (!p) {
        const same = this.byKey.get(projectKey(name));
        if (same && !same.notion_page_id) {
          await this.link(same, id);
          p = same.notion_page_id === id ? same : undefined;
        }
      }
      if (!p) {
        const { data, error } = await this.admin
          .from("ba_projects")
          .insert({ user_id: this.userId, name, notion_page_id: id, active })
          .select("id, name, notion_page_id, active")
          .single();
        if (error) {
          if (error.code === "23505") continue; // linked to another project already
          throw new Error(error.message);
        }
        this.remember(data as LocalProject);
        changed++;
        continue;
      }
      const patch: Partial<LocalProject> = {};
      // renamed in Notion ("RTC" and "RTC Project" are the same name, so yours stays)
      if (projectKey(p.name) !== projectKey(name)) patch.name = name;
      if (p.active !== active) patch.active = active;
      if (!Object.keys(patch).length) continue;
      const { error } = await this.admin.from("ba_projects").update(patch).eq("id", p.id);
      if (error) throw new Error(error.message);
      Object.assign(p, patch);
      changed++;
    }
    return changed;
  }

  /** The linked Notion page of a project (no Notion calls). */
  pageOf(projectId: string | null | undefined): string | null {
    const p = projectId ? this.byId.get(projectId) : undefined;
    return p?.notion_page_id ? normId(p.notion_page_id) : null;
  }

  /** The Notion page for a project, found by name or made in Notion (status Doing). */
  async ensurePage(projectId: string | null | undefined): Promise<string | null> {
    if (!this.db || !projectId) return null;
    const p = this.byId.get(projectId);
    if (!p) return null;
    if (p.notion_page_id) return normId(p.notion_page_id);
    const name = projectName(p.name);
    const res = await this.notion.dataSources.query({
      data_source_id: this.db.id,
      filter: { property: this.db.titleProp, title: { contains: name } } as never,
      page_size: 25,
    });
    const hit = res.results.find(
      (r) => isFullPage(r as never) && !pageTrashed(r as unknown as NotionPage) && projectKey(this.pageTitle(r as unknown as NotionPage)) === projectKey(name),
    );
    let id = hit?.id;
    if (!id) {
      const props: Record<string, unknown> = { [this.db.titleProp]: { title: [{ text: { content: name } }] } };
      if (this.db.hasStatus) props.Status = { status: { name: "Doing" } };
      const page = await this.notion.pages
        .create({ parent: { type: "data_source_id", data_source_id: this.db.id }, properties: props as never })
        .catch((err) => {
          // A Projects database without a "Doing" status: make it without one.
          if (this.db!.hasStatus && APIResponseError.isAPIResponseError(err) && err.code === "validation_error")
            return this.notion.pages.create({
              parent: { type: "data_source_id", data_source_id: this.db!.id },
              properties: { [this.db!.titleProp]: props[this.db!.titleProp] } as never,
            });
          throw err;
        });
      id = page.id;
    }
    await this.link(p, normId(id));
    return normId(id);
  }

  /** The app project for a Notion project page: linked, same name, or new. */
  async projectFor(page: string | null): Promise<string | null> {
    if (!this.db || !page) return null;
    const known = this.byPage.get(page);
    if (known) return known.id;
    let name: string;
    try {
      name = this.pageTitle((await this.notion.pages.retrieve({ page_id: page })) as unknown as NotionPage);
    } catch (err) {
      if (notFound(err)) return null;
      throw err;
    }
    if (!name.trim() || name === "Untitled") return null;
    const same = this.byKey.get(projectKey(name));
    if (same && !same.notion_page_id) {
      await this.link(same, page);
      return same.id;
    }
    const { data, error } = await this.admin
      .from("ba_projects")
      .insert({ user_id: this.userId, name: name.trim().slice(0, 120), notion_page_id: page })
      .select("id, name, notion_page_id")
      .single();
    if (error) throw new Error(error.message);
    this.remember(data as LocalProject);
    return (data as LocalProject).id;
  }

  private pageTitle(p: NotionPage) {
    const prop = p.properties[this.db!.titleProp];
    return ((prop?.title as { plain_text?: string }[] | undefined) ?? []).map((r) => r.plain_text ?? "").join("").trim();
  }
  private async link(p: LocalProject, page: string) {
    // Two app projects can't share a page (unique per person); the second one just isn't linked.
    const { error } = await this.admin.from("ba_projects").update({ notion_page_id: page }).eq("id", p.id).is("notion_page_id", null);
    if (!error) {
      p.notion_page_id = page;
      this.byPage.set(page, p);
    }
  }
}

type Admin = SupabaseClient;

/** A normalized Notion id back in the dashed form Notion returns (and the app stores). */
const dashed = (n: string) => (/^[0-9a-f]{32}$/.test(n) ? `${n.slice(0, 8)}-${n.slice(8, 12)}-${n.slice(12, 16)}-${n.slice(16, 20)}-${n.slice(20)}` : n);

/** Which Notion page each task has, both ways, for Parent Task links. Loaded as needed. */
class TaskPages {
  private page = new Map<string, string | null>(); // task id -> normalized page id
  private task = new Map<string, string>(); // normalized page id -> task id
  constructor(
    private admin: Admin,
    private userId: string,
  ) {}
  set(taskId: string, page: string | null) {
    this.page.set(taskId, page ? normId(page) : null);
    if (page) this.task.set(normId(page), taskId);
  }
  async loadIds(ids: (string | null | undefined)[]) {
    const want = [...new Set(ids.filter((x): x is string => !!x && !this.page.has(x)))];
    for (let i = 0; i < want.length; i += 100) {
      const { data } = await this.admin.from("tasks").select("id, notion_page_id").eq("user_id", this.userId).in("id", want.slice(i, i + 100));
      for (const id of want.slice(i, i + 100)) if (!this.page.has(id)) this.page.set(id, null);
      for (const t of data ?? []) this.set(t.id, t.notion_page_id);
    }
  }
  async loadPages(pages: (string | null | undefined)[]) {
    const want = [...new Set(pages.filter((x): x is string => !!x && !this.task.has(normId(x))).map((x) => dashed(normId(x))))];
    for (let i = 0; i < want.length; i += 100) {
      const { data } = await this.admin.from("tasks").select("id, notion_page_id").eq("user_id", this.userId).in("notion_page_id", want.slice(i, i + 100));
      for (const t of data ?? []) this.set(t.id, t.notion_page_id);
    }
  }
  pageOf = (taskId: string | null | undefined) => (taskId ? (this.page.get(taskId) ?? null) : null);
  taskOf = (page: string | null) => (page ? this.task.get(normId(page)) : undefined);
}

async function markSynced(admin: Admin, t: SyncTask, extra: Record<string, unknown>) {
  // Only if the task didn't change while we talked to Notion; otherwise it goes out again next run.
  const { data } = await admin
    .from("tasks")
    .update({ ...extra, notion_synced_at: new Date().toISOString() })
    .eq("id", t.id)
    .eq("updated_at", t.updated_at)
    .select("id");
  if (data?.length) return true;
  if (Object.keys(extra).length) {
    const { data: d2 } = await admin.from("tasks").update(extra).eq("id", t.id).select("id");
    return !!d2?.length;
  }
  return true;
}

/** Send new and changed Work tasks (and deletions) to Notion. */
export async function pushUser(admin: Admin, notion: Client, s: Settings, optional: Set<string>, links?: ProjectLinks) {
  let pushed = 0;
  // Deleted tasks: move their pages to Notion's trash.
  const { data: gone } = await admin.from("notion_trash").select("page_id").eq("user_id", s.user_id).limit(PUSH_LIMIT);
  for (const g of gone ?? []) {
    try {
      await notion.pages.update({ page_id: g.page_id, in_trash: true });
      pushed++;
    } catch (err) {
      if (!notFound(err) && !archivedErr(err)) throw err;
    }
    await admin.from("notion_trash").delete().eq("page_id", g.page_id);
  }

  const { data, error } = await admin.rpc("notion_pending", { p_user: s.user_id, p_limit: PUSH_LIMIT });
  if (error) throw new Error(error.message);
  // Tasks before their steps, so a step made in the same run can point at its task's new page.
  const list = ((data ?? []) as SyncTask[]).sort((a, b) => Number(!!a.parent_id) - Number(!!b.parent_id));
  const steps = optional.has("Parent Task");
  const tp = new TaskPages(admin, s.user_id);
  if (steps) await tp.loadIds(list.map((t) => t.parent_id));
  for (const t of list) {
    const action = pushAction(t);
    if (action === "skip") continue;
    const page = action === "trash" || !optional.has("Project") ? null : await links?.ensurePage(t.project_id);
    const parentPage = action === "trash" || !steps ? null : tp.pageOf(t.parent_id);
    const properties = fieldsToProps(taskToFields(t, page ?? null, parentPage), optional) as never;
    if (action === "create") {
      const made = await notion.pages.create({ parent: { type: "data_source_id", data_source_id: s.data_source_id! }, properties });
      const ok = await markSynced(admin, t, { notion_page_id: made.id });
      if (!ok) await notion.pages.update({ page_id: made.id, in_trash: true }); // the task was deleted meanwhile
      else if (steps) {
        tp.set(t.id, made.id);
        // Its steps already in Notion get linked to it on the next run.
        await admin.from("tasks").update({ notion_synced_at: null }).eq("parent_id", t.id).not("notion_page_id", "is", null);
      }
      pushed++;
    } else if (action === "update") {
      try {
        await notion.pages.update({ page_id: t.notion_page_id!, properties });
        await markSynced(admin, t, {});
      } catch (err) {
        if (!notFound(err) && !archivedErr(err)) throw err;
        // The page is gone from Notion (or out of reach): unlink; an open Work task gets a new page next run.
        await admin.from("tasks").update({ notion_page_id: null, notion_synced_at: null }).eq("id", t.id);
      }
      pushed++;
    } else {
      // Dropped, or moved out of Work in the app: take it out of Notion.
      try {
        await notion.pages.update({ page_id: t.notion_page_id!, in_trash: true });
      } catch (err) {
        if (!notFound(err) && !archivedErr(err)) throw err;
      }
      await admin.from("tasks").update({ notion_page_id: null, notion_synced_at: null }).eq("id", t.id).eq("updated_at", t.updated_at);
      pushed++;
    }
  }
  return pushed;
}

/** Bring Work tasks added or changed in Notion into the app. A full pull also checks linked open tasks. */
export async function pullUser(
  admin: Admin,
  notion: Client,
  s: Settings,
  full: boolean,
  optional: Set<string> = new Set(Object.keys(OPTIONAL_PROPS)),
  links?: ProjectLinks,
) {
  const today = todayCT();
  const nowISO = new Date().toISOString();
  const area = { property: "Area", select: { equals: NOTION_AREA } };
  const since = s.last_pull_at ? new Date(new Date(s.last_pull_at).getTime() - 5 * 60_000).toISOString() : null;
  const filter =
    full || !since
      ? { and: [area, { property: "Status", status: { does_not_equal: "Done" } }] }
      : { and: [area, { timestamp: "last_edited_time", last_edited_time: { on_or_after: since } }] };

  const pages: NotionPage[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 10; i++) {
    const res = await notion.dataSources.query({
      data_source_id: s.data_source_id!,
      filter: filter as never,
      sorts: [{ timestamp: "last_edited_time", direction: "ascending" }],
      start_cursor: cursor,
      page_size: 100,
    });
    for (const r of res.results) if (isFullPage(r as never)) pages.push(r as unknown as NotionPage);
    if (!res.has_more || !res.next_cursor) break;
    cursor = res.next_cursor;
  }

  let pulled = 0;
  const seen = new Set(pages.map((p) => p.id));
  const linked = new Map<string, SyncTask>();
  for (let i = 0; i < pages.length; i += 100) {
    const ids = pages.slice(i, i + 100).map((p) => p.id);
    const { data } = await admin.from("tasks").select(COLS).eq("user_id", s.user_id).in("notion_page_id", ids);
    for (const t of (data ?? []) as SyncTask[]) linked.set(t.notion_page_id!, t);
  }

  const steps = optional.has("Parent Task");
  const tp = new TaskPages(admin, s.user_id);
  if (steps) {
    await tp.loadIds([...linked.values()].map((t) => t.parent_id));
    await tp.loadPages(pages.map(pageParent));
    for (const t of linked.values()) tp.set(t.id, t.notion_page_id);
  }
  // A step whose task isn't in the app yet: linked once the whole pull is in.
  // synced: whether the task is otherwise in step with Notion (else it goes back out on the push).
  const later: { taskId: string; page: string; synced: boolean }[] = [];
  const mineOf = (t: SyncTask) => taskToFields(t, links?.pageOf(t.project_id) ?? null, steps ? tp.pageOf(t.parent_id) : null);

  // Fields the database doesn't have read as "unchanged".
  const read = (page: NotionPage, t?: SyncTask) => {
    const f = pageToFields(page);
    const mine = t ? mineOf(t) : null;
    if (!optional.has("Priority")) f.priority = mine?.priority ?? "Medium";
    if (!optional.has("Description")) f.notes = mine?.notes ?? "";
    if (!optional.has("Smart List")) f.someday = mine?.someday ?? false;
    if (!optional.has("Project")) f.project = mine?.project ?? null;
    if (!steps) f.parent = mine?.parent ?? null;
    return f;
  };
  const apply = async (t: SyncTask, page: NotionPage) => {
    if (steps) {
      await tp.loadIds([t.parent_id]);
      await tp.loadPages([pageParent(page)]);
    }
    const fields = read(page, t);
    const mine = mineOf(t);
    if (sameFields(mine, fields) || !notionWins(t, page.last_edited_time)) return;
    const patch: Record<string, unknown> = patchFromNotion(t, fields, nowISO);
    if (fields.project !== mine.project) patch.project_id = (await links?.projectFor(fields.project)) ?? null;
    if (fields.parent !== mine.parent) {
      const pid = tp.taskOf(fields.parent);
      if (fields.parent && !pid) later.push({ taskId: t.id, page: fields.parent, synced: true });
      else patch.parent_id = pid ?? null;
    }
    if (!Object.keys(patch).length) return;
    const { data } = await admin
      .from("tasks")
      .update({ ...patch, notion_synced_at: nowISO })
      .eq("id", t.id)
      .eq("updated_at", t.updated_at)
      .select("id");
    if (data?.length) pulled++;
  };

  for (const page of pages) {
    if (pageTrashed(page)) continue;
    const t = linked.get(page.id);
    if (t) {
      await apply(t, page);
      continue;
    }
    const fields = read(page);
    if (fields.status === "Done") continue;
    // An undated or overdue Notion task lands on today; leaving it unsynced sends that day back to Notion.
    const nt = taskFromNotion(fields, today, nowISO);
    const project_id = (await links?.projectFor(fields.project)) ?? null;
    const parent_id = steps ? tp.taskOf(fields.parent) : undefined;
    const projectPage = project_id ? fields.project : null;
    const { data: made, error } = await admin
      .from("tasks")
      .insert({
        ...nt,
        ...(project_id ? { project_id } : {}),
        ...(parent_id ? { parent_id } : {}),
        user_id: s.user_id,
        notion_page_id: page.id,
        notion_synced_at: sameFields(taskToFields(nt, projectPage, parent_id ? fields.parent : null), fields) ? nowISO : null,
      })
      .select("id")
      .single();
    if (!error) {
      pulled++;
      if (steps) {
        tp.set(made.id, page.id);
        if (fields.parent && !parent_id)
          later.push({ taskId: made.id, page: fields.parent, synced: sameFields(taskToFields(nt, projectPage, fields.parent), fields) });
      }
    } else if (!/duplicate key/.test(error.message)) throw new Error(error.message);
  }

  for (const l of later) {
    await tp.loadPages([l.page]);
    const pid = tp.taskOf(l.page);
    // Its task isn't a Work task in the app: leave it unlinked. A loop of steps is refused by the database.
    if (pid) await admin.from("tasks").update({ parent_id: pid, ...(l.synced ? { notion_synced_at: nowISO } : {}) }).eq("id", l.taskId);
  }

  if (full) {
    // Open linked tasks the Notion query didn't return: finished, trashed, or moved out of Work there.
    const { data: open } = await admin
      .from("tasks")
      .select(COLS)
      .eq("user_id", s.user_id)
      .not("notion_page_id", "is", null)
      .in("status", ["todo", "doing"])
      .limit(500);
    for (const t of ((open ?? []) as SyncTask[]).filter((x) => !seen.has(x.notion_page_id!)).slice(0, 60)) {
      let page: NotionPage;
      try {
        page = (await notion.pages.retrieve({ page_id: t.notion_page_id! })) as unknown as NotionPage;
      } catch (err) {
        if (!notFound(err)) throw err;
        await admin.from("tasks").update({ notion_page_id: null, notion_synced_at: null }).eq("id", t.id);
        continue;
      }
      const pending = !t.notion_synced_at || t.updated_at > t.notion_synced_at;
      if (pageTrashed(page)) {
        if (!pending || new Date(page.last_edited_time) >= new Date(t.updated_at)) {
          await admin
            .from("tasks")
            .update({ status: "dropped", notion_page_id: null, notion_synced_at: null })
            .eq("id", t.id)
            .eq("updated_at", t.updated_at);
          pulled++;
        }
      } else if (pageArea(page) !== NOTION_AREA) {
        // Moved out of Work in Notion: it isn't a Work task any more, and only Work tasks sync.
        await admin.from("tasks").update({ area: "personal", notion_page_id: null, notion_synced_at: null }).eq("id", t.id);
        pulled++;
      } else {
        await apply(t, page);
      }
    }
  }
  return pulled;
}

/** One sync run for each person with Notion turned on (in practice, one). */
export async function syncNotion(admin: Admin, opts: { userId?: string; forcePull?: boolean; forceFull?: boolean } = {}) {
  if (!notionConfigured()) return { skipped: "no token" };
  let q = admin.from("notion_settings").select("*").eq("enabled", true);
  if (opts.userId) q = q.eq("user_id", opts.userId);
  const { data: all } = await q;
  const out: { pushed: number; pulled: number; error: string | null }[] = [];
  for (const s of (all ?? []) as Settings[]) {
    // One run at a time per person (the minute cron and "Sync now" can overlap).
    const stale = new Date(Date.now() - 3 * 60_000).toISOString();
    const { data: lock } = await admin
      .from("notion_settings")
      .update({ sync_started_at: new Date().toISOString() })
      .eq("user_id", s.user_id)
      .or(`sync_started_at.is.null,sync_started_at.lt.${stale}`)
      .select("user_id");
    if (!lock?.length) continue;
    const notion = notionClient();
    const now = Date.now();
    const pullDue = opts.forcePull || !s.last_pull_at || now - new Date(s.last_pull_at).getTime() >= PULL_EVERY_MS;
    const fullDue = opts.forceFull || !s.last_full_pull_at || now - new Date(s.last_full_pull_at).getTime() >= FULL_EVERY_MS;
    const r = { pushed: 0, pulled: 0, error: null as string | null };
    const stamp: Record<string, unknown> = {};
    try {
      const ds = await describeDataSource(notion, s.data_source_id!);
      if (ds.missing.length) throw new Error(`The Notion database is missing ${ds.missing.join(", ")}.`);
      const links = await new ProjectLinks(admin, notion, s.user_id, ds.projects).load();
      if (pullDue) {
        const startedAt = new Date().toISOString();
        // Projects first, so tasks that point at a new one find it.
        const since = !fullDue && s.last_pull_at ? new Date(new Date(s.last_pull_at).getTime() - 5 * 60_000).toISOString() : null;
        r.pulled += await links.pullAll(since);
        r.pulled += await pullUser(admin, notion, s, fullDue, ds.optional, links);
        // Action items on meeting notes pages: new ones become tasks (pushed below like any Work task).
        r.pulled += await syncActionItems(admin, notion, s.user_id).catch((err) => {
          console.error("notion action items failed", err);
          return 0;
        });
        stamp.last_pull_at = startedAt;
        if (fullDue) stamp.last_full_pull_at = startedAt;
      }
      r.pushed = await pushUser(admin, notion, s, ds.optional, links);
      if (r.pushed || pullDue) stamp.last_push_at = new Date().toISOString();
      stamp.last_error = null;
      stamp.last_error_at = null;
    } catch (err) {
      r.error = notionError(err);
      stamp.last_error = r.error.slice(0, 500);
      stamp.last_error_at = new Date().toISOString();
      console.error("notion sync failed", err);
    }
    await admin
      .from("notion_settings")
      .update({ ...stamp, pushed: s.pushed + r.pushed, pulled: s.pulled + r.pulled, sync_started_at: null })
      .eq("user_id", s.user_id);
    out.push(r);
  }
  return { people: out.length, results: out };
}
