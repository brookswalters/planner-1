"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Task, TaskStatus } from "@/lib/types";

type Mini = { id: string; title: string; status: TaskStatus; parent_id: string | null };

/**
 * What linked tasks need to show: the title and status of a task's parent or the task it waits on
 * (often on another day), and how many of a task's steps are done.
 */
export function useLinks(tasks: Task[]) {
  const [extra, setExtra] = useState<Mini[]>([]);
  const ids = tasks.map((t) => t.id);
  const want = [...new Set(tasks.flatMap((t) => [t.parent_id, ...(t.wait_ids ?? [])]).filter((x): x is string => !!x && !ids.includes(x)))];
  const key = `${tasks.map((t) => `${t.id}:${t.status}:${t.parent_id ?? ""}:${(t.wait_ids ?? []).join("+")}`).join(",")}`;
  useEffect(() => {
    let live = true;
    const supabase = supabaseBrowser();
    const ids = key ? key.split(",").map((x) => x.split(":")[0]) : [];
    if (!ids.length) {
      setExtra([]); // eslint-disable-line react-hooks/set-state-in-effect
      return;
    }
    Promise.all([
      want.length ? supabase.from("tasks").select("id, title, status, parent_id").in("id", want) : Promise.resolve({ data: [] }),
      supabase.from("tasks").select("id, title, status, parent_id").in("parent_id", ids).neq("status", "dropped"),
    ]).then(([a, b]) => live && setExtra([...((a.data ?? []) as Mini[]), ...((b.data ?? []) as Mini[])]));
    return () => {
      live = false;
    };
    // `want` follows from `key`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const all = new Map<string, Mini>();
  for (const t of extra) all.set(t.id, t);
  for (const t of tasks) all.set(t.id, { id: t.id, title: t.title, status: t.status, parent_id: t.parent_id ?? null });
  const get = (id: string | null | undefined) => (id ? all.get(id) : undefined);
  return {
    get,
    /** Still waiting: the tasks it waits on that aren't finished (done or dropped). */
    waitingOn: (t: Task) =>
      (t.wait_ids ?? []).map((id) => get(id)).filter((b): b is Mini => !!b && b.status !== "done" && b.status !== "dropped"),
    steps: (id: string) => {
      const kids = [...all.values()].filter((x) => x.parent_id === id && x.status !== "dropped");
      return kids.length ? { done: kids.filter((k) => k.status === "done").length, total: kids.length } : null;
    },
  };
}

/** Tasks in order with each step right under its task (steps of steps too). */
export function withSteps<T extends { id: string; parent_id?: string | null }>(list: T[], order: (a: T, b: T) => number) {
  const here = new Set(list.map((t) => t.id));
  const out: { task: T; depth: number }[] = [];
  const add = (t: T, depth: number) => {
    out.push({ task: t, depth });
    for (const k of list.filter((x) => x.parent_id === t.id).sort(order)) add(k, Math.min(depth + 1, 2));
  };
  for (const t of list.filter((x) => !x.parent_id || !here.has(x.parent_id) || x.parent_id === x.id).sort(order)) add(t, 0);
  return out;
}
