"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { todayCT } from "@/lib/time";
import { guessColor, type ParsedSection } from "@/lib/lists";
import type { ListItem, ListSection } from "@/lib/types";

type ListsCtx = {
  ready: boolean;
  sections: ListSection[];
  items: ListItem[]; // open items + items done in the last 7 days
  addSection: (title: string, color?: string) => Promise<ListSection | null>;
  updateSection: (id: string, patch: Partial<Pick<ListSection, "title" | "color" | "sort">>) => Promise<void>;
  deleteSection: (id: string) => Promise<void>;
  moveSection: (id: string, dir: -1 | 1) => Promise<void>;
  addItem: (sectionId: string, text: string) => Promise<void>;
  updateItem: (id: string, patch: Partial<Pick<ListItem, "text" | "section_id" | "remind_at" | "done" | "done_at" | "notified_at" | "repeat_days">>) => Promise<void>;
  setDone: (id: string, done: boolean) => Promise<void>;
  deleteItem: (id: string) => Promise<void>;
  importSections: (parsed: ParsedSection[], colors?: Record<string, string>) => Promise<{ added: number; skipped: number }>;
  planItems: (entries: { itemId: string; date: string | null; startAt: string | null }[]) => Promise<string | null>;
  unplanItem: (itemId: string) => Promise<void>;
};

const Ctx = createContext<ListsCtx | null>(null);
export function useLists() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useLists outside ListsProvider");
  return v;
}

const CACHE_KEY = "lifehub:lists:v1";

export function ListsProvider({ children }: { children: ReactNode }) {
  const supabase = supabaseBrowser();
  const [userId, setUserId] = useState<string | null>(null);
  const [sections, setSections] = useState<ListSection[]>([]);
  const [items, setItems] = useState<ListItem[]>([]);
  const [ready, setReady] = useState(false);

  const revivedOn = useRef<string | null>(null);
  const load = useCallback(async () => {
    // Once a day per open app: bring back repeating items that are due (the nightly job does it too).
    const today = todayCT();
    if (revivedOn.current !== today) {
      revivedOn.current = today;
      await supabase.rpc("revive_repeating", { p_today: today });
    }
    const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const fetchItems = (cols: string) =>
      Promise.all([
        supabase.from("list_items").select(cols).eq("done", false).order("sort").order("created_at"),
        supabase.from("list_items").select(cols).eq("done", true).gte("done_at", weekAgo).order("done_at", { ascending: false }).limit(200),
      ]);
    const [secR, withTask] = await Promise.all([
      supabase.from("list_sections").select("*").order("sort").order("created_at"),
      fetchItems("*, task:tasks(plan_date, start_at, status)"),
    ]);
    // Before the planner-link migration runs, the join fails: fall back to plain items.
    const [openR, doneR] = withTask[0].error ? await fetchItems("*") : withTask;
    if (secR.error || openR.error) return; // table missing (migration not run) or offline: keep what we have
    const s = (secR.data as ListSection[]) ?? [];
    const i = [...((openR.data as unknown as ListItem[]) ?? []), ...((doneR.data as unknown as ListItem[]) ?? [])];
    setSections(s);
    setItems(i);
    setReady(true);
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ sections: s, items: i }));
    } catch {}
  }, [supabase]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const c = JSON.parse(raw);
        // Paint the last known lists instantly (client-only storage).
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSections(c.sections ?? []);
        setItems(c.items ?? []);
        setReady(true);
      }
    } catch {}
    supabase.auth.getSession().then(({ data }) => {
      const uid = data.session?.user.id ?? null;
      setUserId(uid);
      if (uid) load();
    });
  }, [supabase, load]);

  useEffect(() => {
    if (!userId) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(t);
      t = setTimeout(load, 150);
    };
    const filter = `user_id=eq.${userId}`;
    const ch = supabase
      .channel(`lists-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "list_sections", filter }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "list_items", filter }, soon)
      // Planner changes (rescheduled, rolled over, done on Today) update the item's planner badge.
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks", filter }, soon)
      .subscribe();
    const onVisible = () => document.visibilityState === "visible" && soon();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(t);
      document.removeEventListener("visibilitychange", onVisible);
      supabase.removeChannel(ch);
    };
  }, [supabase, userId, load]);

  // ---- sections -------------------------------------------------------------
  const addSection = useCallback(
    async (title: string, color?: string) => {
      const sort = (sections.at(-1)?.sort ?? 0) + 10;
      const { data, error } = await supabase
        .from("list_sections")
        .insert({ title, color: color ?? guessColor(title, sections.map((s) => s.color)), sort })
        .select("*")
        .single();
      if (error) return null;
      setSections((l) => [...l, data as ListSection]);
      return data as ListSection;
    },
    [supabase, sections],
  );

  const updateSection = useCallback(
    async (id: string, patch: Partial<Pick<ListSection, "title" | "color" | "sort">>) => {
      setSections((l) => l.map((s) => (s.id === id ? { ...s, ...patch } : s)).sort((a, b) => a.sort - b.sort));
      await supabase.from("list_sections").update(patch).eq("id", id);
    },
    [supabase],
  );

  const deleteSection = useCallback(
    async (id: string) => {
      setSections((l) => l.filter((s) => s.id !== id));
      setItems((l) => l.filter((i) => i.section_id !== id));
      await supabase.from("list_sections").delete().eq("id", id);
    },
    [supabase],
  );

  const moveSection = useCallback(
    async (id: string, dir: -1 | 1) => {
      const idx = sections.findIndex((s) => s.id === id);
      const other = sections[idx + dir];
      if (idx < 0 || !other) return;
      // Renumber everything so ties can't stick.
      const order = [...sections];
      [order[idx], order[idx + dir]] = [order[idx + dir], order[idx]];
      const renumbered = order.map((s, i) => ({ ...s, sort: (i + 1) * 10 }));
      setSections(renumbered);
      await Promise.all(
        renumbered
          .filter((s) => sections.find((o) => o.id === s.id)?.sort !== s.sort)
          .map((s) => supabase.from("list_sections").update({ sort: s.sort }).eq("id", s.id)),
      );
    },
    [supabase, sections],
  );

  // ---- items ------------------------------------------------------------------
  const addItem = useCallback(
    async (sectionId: string, text: string) => {
      const clean = text.trim();
      if (!clean) return;
      const sort = Math.max(0, ...items.filter((i) => i.section_id === sectionId).map((i) => i.sort)) + 10;
      const temp: ListItem = {
        id: `temp-${Math.random()}`,
        user_id: userId ?? "",
        section_id: sectionId,
        text: clean,
        done: false,
        done_at: null,
        sort,
        remind_at: null,
        notified_at: null,
        created_at: new Date().toISOString(),
      };
      setItems((l) => [...l, temp]);
      const { data, error } = await supabase.from("list_items").insert({ section_id: sectionId, text: clean, sort }).select("*").single();
      setItems((l) => (error ? l.filter((i) => i.id !== temp.id) : l.map((i) => (i.id === temp.id ? (data as ListItem) : i))));
    },
    [supabase, items, userId],
  );

  const updateItem = useCallback(
    async (id: string, patch: Partial<ListItem>) => {
      setItems((l) => l.map((i) => (i.id === id ? { ...i, ...patch } : i)));
      if (id.startsWith("temp-")) return;
      await supabase.from("list_items").update(patch).eq("id", id);
    },
    [supabase],
  );

  const setDone = useCallback(
    (id: string, done: boolean) => updateItem(id, { done, done_at: done ? new Date().toISOString() : null }),
    [updateItem],
  );

  const deleteItem = useCallback(
    async (id: string) => {
      setItems((l) => l.filter((i) => i.id !== id));
      await supabase.from("list_items").delete().eq("id", id);
    },
    [supabase],
  );

  /** Send items to the planner (Today/Week/Someday) as linked tasks. */
  const planItems = useCallback(
    async (entries: { itemId: string; date: string | null; startAt: string | null }[]) => {
      const real = entries.filter((e) => !e.itemId.startsWith("temp-"));
      if (!real.length) return null;
      const { error } = await supabase.rpc("plan_list_items", {
        p_items: real.map((e) => ({ item_id: e.itemId, plan_date: e.date, start_at: e.startAt })),
      });
      if (error) return error.message.includes("plan_list_items") ? "Run the planner-link SQL update in Supabase first." : error.message;
      await load();
      return null;
    },
    [supabase, load],
  );

  /** Take an item off the planner (deletes its task; the list item stays). */
  const unplanItem = useCallback(
    async (itemId: string) => {
      const it = items.find((i) => i.id === itemId);
      if (!it?.task_id) return;
      setItems((l) => l.map((i) => (i.id === itemId ? { ...i, task_id: null, task: null } : i)));
      await supabase.from("tasks").delete().eq("id", it.task_id);
    },
    [supabase, items],
  );

  /** Merge pasted sections in: same-named sections are reused, open duplicates are skipped. */
  const importSections = useCallback(
    async (parsed: ParsedSection[], colors: Record<string, string> = {}) => {
      let added = 0;
      let skipped = 0;
      const used = sections.map((s) => s.color);
      let sort = sections.at(-1)?.sort ?? 0;
      const allSections = [...sections];
      for (const p of parsed) {
        let sec = allSections.find((s) => s.title.trim().toLowerCase() === p.title.trim().toLowerCase());
        if (!sec) {
          sort += 10;
          const color = colors[p.title] ?? guessColor(p.title, used);
          used.push(color);
          const { data, error } = await supabase.from("list_sections").insert({ title: p.title, color, sort }).select("*").single();
          if (error) continue;
          sec = data as ListSection;
          allSections.push(sec);
        }
        // Skip what's already listed, and what was checked off this week (re-pasting an old note shouldn't revive it).
        const known = items.filter((i) => i.section_id === sec!.id).map((i) => i.text.trim().toLowerCase());
        const fresh = p.items.filter((t) => !known.includes(t.trim().toLowerCase()));
        skipped += p.items.length - fresh.length;
        if (fresh.length) {
          const base = Math.max(0, ...items.filter((i) => i.section_id === sec!.id).map((i) => i.sort));
          const { error } = await supabase
            .from("list_items")
            .insert(fresh.map((text, k) => ({ section_id: sec!.id, text, sort: base + (k + 1) * 10 })));
          if (!error) added += fresh.length;
        }
      }
      await load();
      return { added, skipped };
    },
    [supabase, sections, items, load],
  );

  const value = useMemo(
    () => ({ ready, sections, items, addSection, updateSection, deleteSection, moveSection, addItem, updateItem, setDone, deleteItem, importSections, planItems, unplanItem }),
    [ready, sections, items, addSection, updateSection, deleteSection, moveSection, addItem, updateItem, setDone, deleteItem, importSections, planItems, unplanItem],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
