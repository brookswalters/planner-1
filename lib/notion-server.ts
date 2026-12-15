import "server-only";
import { APIResponseError, Client, isFullDataSource, isFullPage } from "@notionhq/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  NOTION_AREA,
  OPTIONAL_PROPS,
  fieldsToProps,
  missingProps,
  notionWins,
  pageArea,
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
import { todayCT } from "@/lib/time";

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
const COLS = "id, title, notes, area, status, priority, plan_date, due_at, notion_page_id, updated_at, notion_synced_at";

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
  const props = ds.properties as Record<string, { type: string }>;
  const optional = new Set(
    Object.entries(OPTIONAL_PROPS)
      .filter(([n, t]) => props[n]?.type === t)
      .map(([n]) => n),
  );
  return { id: ds.id, name: title(ds.title), missing: missingProps(props), optional };
}

type Admin = SupabaseClient;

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
export async function pushUser(admin: Admin, notion: Client, s: Settings, optional: Set<string>) {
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
  for (const t of (data ?? []) as SyncTask[]) {
    const action = pushAction(t);
    if (action === "skip") continue;
    const properties = fieldsToProps(taskToFields(t), optional) as never;
    if (action === "create") {
      const page = await notion.pages.create({ parent: { type: "data_source_id", data_source_id: s.data_source_id! }, properties });
      const ok = await markSynced(admin, t, { notion_page_id: page.id });
      if (!ok) await notion.pages.update({ page_id: page.id, in_trash: true }); // the task was deleted meanwhile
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

  // Fields the database doesn't have read as "unchanged".
  const read = (page: NotionPage, t?: SyncTask) => {
    const f = pageToFields(page);
    const mine = t ? taskToFields(t) : null;
    if (!optional.has("Priority")) f.priority = mine?.priority ?? "Medium";
    if (!optional.has("Description")) f.notes = mine?.notes ?? "";
    if (!optional.has("Smart List")) f.someday = mine?.someday ?? false;
    return f;
  };
  const apply = async (t: SyncTask, page: NotionPage) => {
    const fields = read(page, t);
    if (sameFields(taskToFields(t), fields) || !notionWins(t, page.last_edited_time)) return;
    const patch = patchFromNotion(t, fields, nowISO);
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
    const { error } = await admin
      .from("tasks")
      .insert({
        ...nt,
        user_id: s.user_id,
        notion_page_id: page.id,
        notion_synced_at: sameFields(taskToFields(nt), fields) ? nowISO : null,
      });
    if (!error) pulled++;
    else if (!/duplicate key/.test(error.message)) throw new Error(error.message);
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
      if (pullDue) {
        const startedAt = new Date().toISOString();
        r.pulled = await pullUser(admin, notion, s, fullDue, ds.optional);
        stamp.last_pull_at = startedAt;
        if (fullDue) stamp.last_full_pull_at = startedAt;
      }
      r.pushed = await pushUser(admin, notion, s, ds.optional);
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
