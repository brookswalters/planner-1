// Action items on your Notion meeting notes pages (the ones "Start notes in Notion" made) come back as tasks,
// and stay ticked the same in both places. Runs with the Notion pull every 15 minutes.
import type { Client } from "@notionhq/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, todayCT } from "@/lib/time";

type Block = { id: string; type: string; [k: string]: unknown };
export type ActionItem = { id: string; text: string; checked: boolean };

const HEADINGS = new Set(["heading_1", "heading_2", "heading_3"]);
const ACTION_HEAD = /\b(action items?|to-?dos?|follow-?ups?|next steps)\b/i;
const plain = (rt: unknown) => ((rt as { plain_text?: string; text?: { content?: string } }[] | undefined) ?? []).map((t) => t.plain_text ?? t.text?.content ?? "").join("");

/** The checkboxes under an "Action items" (or "To-dos", "Follow-ups", "Next steps") heading, up to the next heading. */
export function actionItemsOf(blocks: Block[]): ActionItem[] {
  const out: ActionItem[] = [];
  let inside = false;
  for (const b of blocks) {
    if (HEADINGS.has(b.type)) {
      inside = ACTION_HEAD.test(plain((b[b.type] as { rich_text?: unknown })?.rich_text));
      continue;
    }
    if (!inside || b.type !== "to_do") continue;
    const td = b.to_do as { rich_text?: unknown; checked?: boolean };
    const text = plain(td.rich_text).replace(/\s+/g, " ").trim();
    if (text) out.push({ id: b.id, text: text.slice(0, 200), checked: !!td.checked });
  }
  return out;
}

async function childrenOf(notion: Client, pageId: string): Promise<Block[]> {
  const out: Block[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 5; i++) {
    const res = await notion.blocks.children.list({ block_id: pageId, page_size: 100, start_cursor: cursor });
    out.push(...(res.results as unknown as Block[]));
    if (!res.has_more || !res.next_cursor) break;
    cursor = res.next_cursor;
  }
  return out;
}

const gone = (err: unknown) => {
  const code = (err as { code?: string })?.code;
  return code === "object_not_found" || code === "restricted_resource" || code === "validation_error";
};

/** New unchecked action items become tasks; ticking one off in either place ticks the other. Returns how many changed. */
export async function syncActionItems(admin: SupabaseClient, notion: Client, uid: string): Promise<number> {
  const today = todayCT();
  const { data: notes } = await admin
    .from("meeting_notes")
    .select("title_key, day, notion_page_id")
    .eq("user_id", uid)
    .gte("day", addDays(today, -30))
    .order("day", { ascending: false })
    .limit(40);
  if (!notes?.length) return 0;
  const { data: tags } = await admin.from("meeting_tags").select("title_key, area, project_id").eq("user_id", uid);
  const tagOf = new Map((tags ?? []).map((t) => [t.title_key as string, t]));
  let changed = 0;
  for (const n of notes) {
    let items: ActionItem[];
    try {
      items = actionItemsOf(await childrenOf(notion, n.notion_page_id as string));
    } catch (err) {
      if (gone(err)) continue;
      throw err;
    }
    if (!items.length) continue;
    const { data: known } = await admin
      .from("meeting_action_items")
      .select("block_id, task_id, tasks(status, title)")
      .eq("user_id", uid)
      .in(
        "block_id",
        items.map((i) => i.id),
      );
    const byBlock = new Map((known ?? []).map((k) => [k.block_id as string, k as unknown as { task_id: string | null; tasks: { status: string } | null }]));
    const tag = tagOf.get(n.title_key as string);
    const area = (tag?.area as string | undefined) ?? "work";
    for (const it of items) {
      const k = byBlock.get(it.id);
      if (!k) {
        // First time seen: an open item becomes a task; one already ticked is just remembered.
        let task_id: string | null = null;
        if (!it.checked) {
          const { data: t, error } = await admin
            .from("tasks")
            .insert({
              user_id: uid,
              title: it.text,
              area,
              plan_date: today,
              priority: 2,
              source: "meeting",
              project_id: area === "work" ? ((tag?.project_id as string | null) ?? null) : null,
              notes: `Action item from meeting notes (${n.day})`,
            })
            .select("id")
            .single();
          if (error) throw new Error(`Couldn't add an action item: ${error.message}`);
          task_id = t.id as string;
          changed++;
        }
        await admin.from("meeting_action_items").insert({ user_id: uid, block_id: it.id, page_id: n.notion_page_id, task_id });
        continue;
      }
      if (!k.task_id || !k.tasks) continue;
      const done = k.tasks.status === "done";
      if (it.checked && !done && k.tasks.status !== "dropped") {
        await admin.from("tasks").update({ status: "done", completed_at: new Date().toISOString() }).eq("id", k.task_id);
        changed++;
      } else if (!it.checked && done) {
        try {
          await notion.blocks.update({ block_id: it.id, to_do: { checked: true } } as never);
          changed++;
        } catch (err) {
          if (!gone(err)) throw err;
        }
      }
    }
  }
  return changed;
}
