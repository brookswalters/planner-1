import "server-only";
import { APIResponseError, isFullDataSource, isFullPage, type Client } from "@notionhq/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { meetingKey } from "@/lib/meetings";
import { normId, pageTrashed, type NotionPage } from "@/lib/notion";
import { describeDataSource, ProjectLinks } from "@/lib/notion-server";
import { longDate, prettyDate, todayCT } from "@/lib/time";

// Your Work pages in Notion beyond tasks: meeting notes, 1 on 1s and documents. Pages are made only when you
// tap a button; the app reads back titles and links to show under a project. Nothing here leaves the app
// except into your own Notion.

export type HubKind = "meetings" | "oneonone" | "docs";
export const HUB_COLS = { meetings: "meetings_ds", oneonone: "oneonone_ds", docs: "docs_ds" } as const;

type Hub = { id: string; titleProp: string; dateProp: string | null; projectProp: string | null };
type Admin = SupabaseClient;

const text = (content: string) => (content ? [{ type: "text" as const, text: { content: content.slice(0, 1900) } }] : []);
const heading = (t: string) => ({ object: "block" as const, type: "heading_2" as const, heading_2: { rich_text: text(t) } });
const bullet = (t: string) => ({ object: "block" as const, type: "bulleted_list_item" as const, bulleted_list_item: { rich_text: text(t) } });
const todo = (t: string) => ({ object: "block" as const, type: "to_do" as const, to_do: { rich_text: text(t), checked: false } });
const urlOf = (p: { id: string; url?: string }) => p.url ?? `https://www.notion.so/${normId(p.id)}`;
const notFound = (err: unknown) => APIResponseError.isAPIResponseError(err) && (err.code === "object_not_found" || err.code === "restricted_resource");

/** A database's title field, its first date field, and the field that links to your Projects database. */
export async function describeHub(notion: Client, id: string, projectsId: string | null): Promise<Hub & { name: string }> {
  const ds = await notion.dataSources.retrieve({ data_source_id: id });
  if (!isFullDataSource(ds)) throw new Error("Notion didn't return the database's fields.");
  const props = Object.entries(ds.properties as Record<string, { type: string; relation?: { data_source_id?: string } }>);
  const titleProp = props.find(([, v]) => v.type === "title")?.[0];
  if (!titleProp) throw new Error("That database has no title field.");
  const dates = props.filter(([, v]) => v.type === "date");
  const dateProp = (dates.find(([n]) => /date|when|day/i.test(n)) ?? dates[0])?.[0] ?? null;
  const rels = props.filter(([, v]) => v.type === "relation");
  const projectProp =
    (projectsId ? rels.find(([, v]) => v.relation?.data_source_id && normId(v.relation.data_source_id) === normId(projectsId)) : undefined)?.[0] ??
    rels.find(([n]) => /project/i.test(n))?.[0] ??
    null;
  return { id: ds.id, name: (ds.title as { plain_text?: string }[]).map((t) => t.plain_text ?? "").join("") || "Untitled", titleProp, dateProp, projectProp };
}

async function context(admin: Admin, notion: Client, uid: string) {
  const { data: s } = await admin.from("notion_settings").select("*").eq("user_id", uid).maybeSingle();
  if (!s?.enabled || !s.data_source_id) throw new Error("Turn on Notion in Settings first.");
  const tasks = await describeDataSource(notion, s.data_source_id).catch(() => null);
  const links = await new ProjectLinks(admin, notion, uid, tasks?.projects ?? null).load();
  return { s: s as Record<string, string | null>, projectsId: tasks?.projects?.id ?? null, links };
}

function props(h: Hub, title: string, day: string | null, projectPage: string | null) {
  const p: Record<string, unknown> = { [h.titleProp]: { title: text(title) } };
  if (h.dateProp && day) p[h.dateProp] = { date: { start: day } };
  if (h.projectProp && projectPage) p[h.projectProp] = { relation: [{ id: projectPage }] };
  return p;
}

/** The Notion notes page for a meeting on a day: the one made before, or a new one (date and project filled in). */
export async function meetingNote(admin: Admin, notion: Client, uid: string, m: { title: string; day: string; project_id: string | null }) {
  const key = meetingKey(m.title);
  if (!key) throw new Error("That meeting has no name.");
  const { data: have } = await admin.from("meeting_notes").select("*").eq("user_id", uid).eq("title_key", key).eq("day", m.day).maybeSingle();
  if (have) {
    try {
      const page = await notion.pages.retrieve({ page_id: have.notion_page_id });
      if (isFullPage(page) && !pageTrashed(page as unknown as NotionPage)) return { url: have.url as string, made: false };
    } catch (err) {
      if (!notFound(err)) throw err;
    }
    await admin.from("meeting_notes").delete().eq("user_id", uid).eq("title_key", key).eq("day", m.day);
  }
  const { s, projectsId, links } = await context(admin, notion, uid);
  if (!s.meetings_ds) throw new Error("Pick your meeting notes database in Settings → Notion.");
  const h = await describeHub(notion, s.meetings_ds, projectsId);
  const projectPage = m.project_id ? await links.ensurePage(m.project_id) : null;
  const carry = await openFromLastTime(admin, uid, key, m.day);
  const page = await notion.pages.create({
    parent: { type: "data_source_id", data_source_id: h.id },
    properties: props(h, m.title.trim().slice(0, 200), m.day, projectPage) as never,
    children: [
      heading("Notes"),
      bullet(""),
      heading("Decisions"),
      bullet(""),
      heading("Action items"),
      ...carry.map((t) => todo(t.title)),
      todo(""),
    ] as never,
  });
  const url = urlOf(page as { id: string; url?: string });
  await admin.from("meeting_notes").upsert({ user_id: uid, title_key: key, day: m.day, notion_page_id: page.id, url }, { onConflict: "user_id,title_key,day" });
  // The carried-over checkboxes stay tied to their existing tasks (no duplicates when action items sync).
  if (carry.length) {
    try {
      const kids = (await notion.blocks.children.list({ block_id: page.id, page_size: 100 })).results as { id: string; type: string }[];
      const todos = kids.filter((b) => b.type === "to_do").slice(0, carry.length);
      if (todos.length)
        await admin
          .from("meeting_action_items")
          .upsert(todos.map((b, i) => ({ user_id: uid, block_id: b.id, page_id: page.id, task_id: carry[i].id })), { onConflict: "user_id,block_id" });
    } catch (err) {
      console.error("carry-over links failed", err);
    }
  }
  return { url, made: true, carried: carry.length };
}

/** Action items from the last time this meeting met that are still open (their tasks aren't done). */
async function openFromLastTime(admin: Admin, uid: string, key: string, day: string): Promise<{ id: string; title: string }[]> {
  const { data: last } = await admin
    .from("meeting_notes")
    .select("notion_page_id")
    .eq("user_id", uid)
    .eq("title_key", key)
    .lt("day", day)
    .order("day", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!last) return [];
  const { data: links } = await admin
    .from("meeting_action_items")
    .select("task_id")
    .eq("user_id", uid)
    .eq("page_id", last.notion_page_id)
    .not("task_id", "is", null);
  const ids = [...new Set((links ?? []).map((l) => l.task_id as string))];
  if (!ids.length) return [];
  const { data: open } = await admin.from("tasks").select("id, title").eq("user_id", uid).in("id", ids).in("status", ["todo", "doing"]).order("created_at").limit(30);
  return ((open ?? []) as { id: string; title: string }[]).map((t) => ({ id: t.id, title: t.title.slice(0, 200) }));
}

const para = (t: string, bold = false) => ({
  object: "block" as const,
  type: "paragraph" as const,
  paragraph: { rich_text: t ? [{ type: "text" as const, text: { content: t.slice(0, 1900) }, annotations: { bold } }] : [] },
});
const SECTIONS = new Set(["Done", "Wins", "Meetings", "Still open"]);

/** The week recap text (from Work → Week) as Notion blocks: sections become headings, "- " lines bullets. */
export function recapBlocks(recap: string) {
  const lines = recap.split("\n").slice(1); // the first line is the page title
  const out: ReturnType<typeof heading | typeof bullet | typeof para>[] = [];
  for (const raw of lines.slice(0, 400)) {
    const l = raw.trimEnd();
    if (!l.trim()) continue;
    if (SECTIONS.has(l)) out.push(heading(l));
    else if (/^\s*- /.test(l)) out.push(bullet(l.replace(/^\s*- /, "")));
    else if (/:$/.test(l)) out.push(para(l.slice(0, -1), true));
    else out.push(para(l));
  }
  return out;
}

/** Save a week recap as a page in your Documents database. Saving the same week again replaces its page. */
export async function saveWeekRecap(admin: Admin, notion: Client, uid: string, r: { week: string; text: string }) {
  const { s, projectsId } = await context(admin, notion, uid);
  if (!s.docs_ds) throw new Error("Pick your documents database in Settings → Notion.");
  const h = await describeHub(notion, s.docs_ds, projectsId);
  const title = `Week recap · week of ${new Date(r.week + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}`;
  const old = await notion.dataSources.query({ data_source_id: h.id, filter: { property: h.titleProp, title: { contains: title } } as never, page_size: 10 });
  for (const p of old.results) await notion.pages.update({ page_id: p.id, in_trash: true } as never).catch(() => {});
  const page = await notion.pages.create({
    parent: { type: "data_source_id", data_source_id: h.id },
    properties: props(h, title, r.week, null) as never,
    children: recapBlocks(r.text).slice(0, 100) as never,
  });
  return { url: urlOf(page as { id: string; url?: string }), replaced: old.results.length > 0 };
}

/** A new 1 on 1 page with your open topics as checkboxes; the topics are marked sent. */
export async function startOneOnOne(admin: Admin, notion: Client, uid: string) {
  const { s, projectsId } = await context(admin, notion, uid);
  if (!s.oneonone_ds) throw new Error("Pick your 1 on 1 database in Settings → Notion.");
  const h = await describeHub(notion, s.oneonone_ds, projectsId);
  const { data: topics } = await admin
    .from("one_on_one_topics")
    .select("id, text, project_id, ba_projects(name)")
    .eq("user_id", uid)
    .is("sent_at", null)
    .order("created_at")
    .limit(80);
  const list = (topics ?? []) as unknown as { id: string; text: string; ba_projects: { name: string } | null }[];
  const { data: work } = await admin.from("work_settings").select("manager, last_one_on_one").eq("user_id", uid).maybeSingle();
  let wq = admin.from("work_wins").select("text").eq("user_id", uid).order("day").limit(40);
  if (work?.last_one_on_one) wq = wq.gt("day", work.last_one_on_one);
  const { data: wins } = await wq;
  const today = todayCT();
  const title = `1 on 1${work?.manager ? ` with ${work.manager}` : ""} · ${longDate(today)}`;
  const page = await notion.pages.create({
    parent: { type: "data_source_id", data_source_id: h.id },
    properties: props(h, title, today, null) as never,
    children: [
      heading("To talk about"),
      ...(list.length ? list.map((t) => todo(t.ba_projects?.name ? `${t.text} (${t.ba_projects.name})` : t.text)) : [todo("")]),
      ...(wins?.length ? [heading("Wins since last time"), ...wins.map((x) => bullet(x.text as string))] : []),
      heading("Notes"),
      bullet(""),
      heading("Follow-ups"),
      todo(""),
    ] as never,
  });
  const url = urlOf(page as { id: string; url?: string });
  // "Wins since my last 1:1" starts over from here
  await admin.from("work_settings").upsert({ user_id: uid, last_one_on_one: today }, { onConflict: "user_id" });
  if (list.length)
    await admin
      .from("one_on_one_topics")
      .update({ sent_at: new Date().toISOString(), sent_url: url })
      .in(
        "id",
        list.map((t) => t.id),
      );
  return { url, topics: list.length, when: prettyDate(today, today) };
}

export type NotionLink = { title: string; url: string; date: string | null };

/** A project's page, meeting notes and documents in Notion (newest first). */
export async function projectNotion(admin: Admin, notion: Client, uid: string, projectId: string) {
  const { data: p } = await admin.from("ba_projects").select("notion_page_id").eq("user_id", uid).eq("id", projectId).maybeSingle();
  const { s, projectsId } = await context(admin, notion, uid);
  const page = p?.notion_page_id ? normId(p.notion_page_id) : null;
  const out: { page: string | null; meetings: NotionLink[] | null; docs: NotionLink[] | null } = {
    page: page ? `https://www.notion.so/${page}` : null,
    meetings: null,
    docs: null,
  };
  if (!page) return out;
  for (const kind of ["meetings", "docs"] as const) {
    const id = s[HUB_COLS[kind]];
    if (!id) continue;
    try {
      const h = await describeHub(notion, id, projectsId);
      if (!h.projectProp) continue;
      const res = await notion.dataSources.query({
        data_source_id: h.id,
        filter: { property: h.projectProp, relation: { contains: page } } as never,
        sorts: [h.dateProp ? { property: h.dateProp, direction: "descending" } : { timestamp: "created_time", direction: "descending" }] as never,
        page_size: 10,
      });
      out[kind] = res.results
        .filter((r) => isFullPage(r as never) && !pageTrashed(r as unknown as NotionPage))
        .map((r) => {
          const pg = r as unknown as NotionPage & { url?: string };
          const t = pg.properties[h.titleProp]?.title as { plain_text?: string }[] | undefined;
          const d = h.dateProp ? (pg.properties[h.dateProp]?.date as { start?: string } | null)?.start : null;
          return { title: (t ?? []).map((x) => x.plain_text ?? "").join("").trim() || "Untitled", url: urlOf(pg), date: d ? d.slice(0, 10) : null };
        });
    } catch (err) {
      if (!notFound(err)) throw err;
    }
  }
  return out;
}
