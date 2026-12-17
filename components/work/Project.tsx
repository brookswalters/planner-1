"use client";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { Sheet } from "@/components/Sheet";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useNotionHub } from "./notionHub";
import { useMeetingTags } from "@/components/calendar/useMeetingTags";
import { meetingKey } from "@/lib/meetings";
import { addDays, ctDateOf, ctToISO, formatTimeOf, prettyDate } from "@/lib/time";
import type { CalEvent, Task } from "@/lib/types";
import { BA_SECTIONS, type BaItem, type BaKind, type BaProject } from "@/lib/work";
import type { WorkApi } from "./useWork";
import { Chip, Field, Group, H2 } from "./WorkView";

const STATUS_STYLE: Record<string, string> = {
  open: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  asked: "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200",
  answered: "bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-200",
  proposed: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  agreed: "bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-200",
  done: "bg-stone-200 text-stone-700 dark:bg-stone-700 dark:text-stone-200",
  dropped: "bg-stone-100 text-stone-500 line-through dark:bg-stone-800",
};

export function ProjectNotebook({ w }: { w: WorkApi }) {
  const [pid, setPid] = useState<string | null>(null);
  const [editProject, setEditProject] = useState<Partial<BaProject> | null>(null);
  const [showDone, setShowDone] = useState(false);
  const active = w.projects.filter((p) => p.active);
  const project = w.projects.find((p) => p.id === pid) ?? active[active.length - 1] ?? w.projects[w.projects.length - 1] ?? null;

  if (!project) return <NewProject w={w} />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {w.projects.length > 1 && (
          <div className="flex flex-wrap gap-1" role="group" aria-label="Project">
            {w.projects
              .filter((p) => p.active || showDone || p.id === project.id)
              .map((p) => (
                <Chip key={p.id} on={p.id === project.id} onClick={() => setPid(p.id)}>
                  {p.name}
                  {!p.active && " (done)"}
                </Chip>
              ))}
            {w.projects.some((p) => !p.active) && (
              <button className="btn-ghost min-h-9 px-2 text-sm text-stone-500" onClick={() => setShowDone((v) => !v)}>
                {showDone ? "Hide done" : `+ ${w.projects.filter((p) => !p.active && p.id !== project.id).length} done`}
              </button>
            )}
          </div>
        )}
        <h2 className="mr-auto text-xl font-semibold">{project.name}</h2>
        {project.notes_url && (
          <a className="btn-outline text-sm" href={project.notes_url} target="_blank" rel="noreferrer">
            Meeting notes ↗
          </a>
        )}
        <button className="btn-ghost text-sm" onClick={() => setEditProject(project)}>
          Edit
        </button>
        <button className="btn-ghost text-sm" onClick={() => setEditProject({})}>
          New project
        </button>
      </div>
      <ProjectTasks key={project.id} projectId={project.id} />
      <ProjectMeetings key={"m" + project.id} projectId={project.id} />
      <ProjectInNotion key={"n" + project.id} projectId={project.id} />
      <div className="grid gap-4 md:grid-cols-2">
        {BA_SECTIONS.map((s) => (
          <Section key={s.kind} w={w} project={project} kind={s.kind} />
        ))}
      </div>
      {editProject && <ProjectSheet w={w} project={editProject} onClose={() => setEditProject(null)} onSaved={() => setPid(null)} />}
    </div>
  );
}

/** Meetings tagged with this project (tap a meeting on Today or the calendar to tag it): coming up, then recent. */
function ProjectMeetings({ projectId }: { projectId: string }) {
  const { today } = useData();
  const { tags } = useMeetingTags();
  const [events, setEvents] = useState<CalEvent[] | null>(null);
  const keys = [...tags].filter(([, t]) => t.project_id === projectId).map(([k]) => k);
  const want = keys.join("\n");
  useEffect(() => {
    if (!want) return;
    let live = true;
    supabaseBrowser()
      .from("events_cache")
      .select("id, calendar, title, start_at, end_at, all_day")
      .gte("start_at", ctToISO(addDays(today, -30), 0))
      .lt("start_at", ctToISO(addDays(today, 30), 0))
      .order("start_at")
      .limit(1000)
      .then(({ data }) => live && setEvents((data ?? []) as CalEvent[]));
    return () => {
      live = false;
    };
  }, [want, today]);
  if (!keys.length) return null;
  const mine = (events ?? []).filter((e) => keys.includes(meetingKey(e.title)) && e.start_at);
  const coming = mine.filter((e) => ctDateOf(e.start_at!) >= today).slice(0, 8);
  const past = mine.filter((e) => ctDateOf(e.start_at!) < today).reverse().slice(0, 5);
  const row = (e: CalEvent) => (
    <li key={e.id} className="flex min-h-10 items-center gap-2 text-sm">
      <span className="tnum w-28 shrink-0 text-stone-500">
        {prettyDate(ctDateOf(e.start_at!), today)}
        {e.all_day ? "" : ` ${formatTimeOf(e.start_at!)}`}
      </span>
      <span className="truncate">{e.title}</span>
    </li>
  );
  return (
    <section className="card p-4" aria-label="Project meetings">
      <H2>Meetings</H2>
      {!coming.length && !past.length && <p className="mt-1 text-sm text-stone-500">None on your calendar in the last or next 30 days.</p>}
      {coming.length > 0 && <ul className="mt-1">{coming.map(row)}</ul>}
      {past.length > 0 && (
        <>
          <div className="mt-2 text-xs font-medium uppercase tracking-wide text-stone-500">Recent</div>
          <ul>{past.map(row)}</ul>
        </>
      )}
    </section>
  );
}

type NotionLink = { title: string; url: string; date: string | null };
type InNotion = { page: string | null; meetings: NotionLink[] | null; docs: NotionLink[] | null };

/** The project's page in Notion plus the meeting notes and documents linked to it there (read when you open it). */
function ProjectInNotion({ projectId }: { projectId: string }) {
  const hub = useNotionHub();
  const { today } = useData();
  const [got, setGot] = useState<{ data?: InNotion; error?: string } | null>(null);
  const on = !!hub;
  useEffect(() => {
    if (!on) return;
    let live = true;
    fetch(`/api/notion/work?project_id=${encodeURIComponent(projectId)}`)
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (live) setGot(r.ok ? { data: j as InNotion } : { error: (j as { error?: string }).error ?? "Couldn't reach Notion." });
      })
      .catch(() => live && setGot({ error: "Couldn't reach Notion." }));
    return () => {
      live = false;
    };
  }, [on, projectId]);
  if (!hub) return null;
  const list = (label: string, items: NotionLink[] | null | undefined, none: string) =>
    items === null || items === undefined ? null : (
      <div className="mt-2">
        <div className="text-xs font-medium uppercase tracking-wide text-stone-500">{label}</div>
        {!items.length && <p className="text-sm text-stone-500">{none}</p>}
        <ul>
          {items.map((l) => (
            <li key={l.url} className="flex min-h-10 items-center gap-2 text-sm">
              {l.date && <span className="tnum w-24 shrink-0 text-stone-500">{prettyDate(l.date, today)}</span>}
              <a className="truncate underline-offset-2 hover:underline" href={l.url} target="_blank" rel="noreferrer">
                {l.title} ↗
              </a>
            </li>
          ))}
        </ul>
      </div>
    );
  const d = got?.data;
  return (
    <section className="card p-4" aria-label="Project in Notion">
      <div className="flex flex-wrap items-center gap-2">
        <H2>In Notion</H2>
        {d?.page && (
          <a className="btn-outline ml-auto text-sm" href={d.page} target="_blank" rel="noreferrer">
            Open in Notion ↗
          </a>
        )}
      </div>
      {!got && <p className="mt-1 text-sm text-stone-500">Loading…</p>}
      {got?.error && <p className="mt-1 text-sm text-red-700">{got.error}</p>}
      {d && !d.page && <p className="mt-1 text-sm text-stone-500">This project isn&apos;t in Notion yet. It gets a page the next time a task in it syncs.</p>}
      {d?.page && list("Meeting notes", d.meetings, hub.meetings_ds ? "No meeting notes linked to this project yet." : "")}
      {d?.page && list("Documents", d.docs, hub.docs_ds ? "No documents linked to this project yet." : "")}
      {d?.page && !hub.meetings_ds && !hub.docs_ds && (
        <p className="mt-1 text-sm text-stone-500">Pick your Meeting Notes and Document Hub databases in Settings → Notion to list them here.</p>
      )}
    </section>
  );
}

/** The project's open tasks (from the brain dump's Project chip, or Notion), soonest first. */
function ProjectTasks({ projectId }: { projectId: string }) {
  const { setDone, today, tasks: todays } = useData();
  const [list, setList] = useState<Task[] | null>(null);
  const [doneIds, setDoneIds] = useState<Set<string>>(new Set());
  // Reload when today's tasks change (added from the brain dump, finished on Today, a Notion pull).
  const stamp = todays.map((t) => `${t.id}:${t.status}`).join(",");
  useEffect(() => {
    let live = true;
    supabaseBrowser()
      .from("tasks")
      .select("*")
      .eq("project_id", projectId)
      .in("status", ["todo", "doing"])
      .order("plan_date", { ascending: true, nullsFirst: false })
      .limit(100)
      .then(({ data }) => live && setList((data ?? []) as Task[]));
    return () => {
      live = false;
    };
  }, [projectId, stamp]);
  if (!list) return null;
  return (
    <section className="card p-4" aria-label="Project tasks">
      <div className="mb-2 flex items-center justify-between">
        <H2>Tasks</H2>
        <span className="text-xs text-stone-500">{list.length ? `${list.length} open` : ""}</span>
      </div>
      {list.length === 0 ? (
        <p className="text-sm text-stone-500">
          No open tasks. In the brain dump, put the project&apos;s name on a line above your bullets, or pick it on a task&apos;s 📁 chip.
        </p>
      ) : (
        <ul className="divide-y divide-stone-100 dark:divide-stone-800">
          {list.map((t) => {
            const done = doneIds.has(t.id);
            return (
              <li key={t.id} className="flex min-h-11 items-center gap-3 py-1">
                <input
                  type="checkbox"
                  className="size-5 shrink-0"
                  checked={done}
                  aria-label={`Done: ${t.title}`}
                  onChange={async (e) => {
                    const on = e.target.checked;
                    setDoneIds((s) => {
                      const n = new Set(s);
                      if (on) n.add(t.id);
                      else n.delete(t.id);
                      return n;
                    });
                    await setDone(t.id, on);
                  }}
                />
                <span className={`min-w-0 flex-1 ${done ? "text-stone-400 line-through" : ""}`}>{t.title}</span>
                {t.plan_date && (
                  <span className={`shrink-0 text-xs ${t.plan_date < today ? "text-red-600" : "text-stone-500"}`}>{prettyDate(t.plan_date, today)}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function NewProject({ w }: { w: WorkApi }) {
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const bad = url.trim() !== "" && !/^https:\/\//.test(url.trim());
  return (
    <section className="card mx-auto max-w-xl space-y-3 p-5" aria-label="Start a project notebook">
      <h2 className="text-xl font-semibold">Your BA project notebook</h2>
      <p className="text-stone-600 dark:text-stone-400">
        Requirements, decisions (what, who, when), open questions and stakeholders in one place. Meeting notes stay in Notion. Add a link
        and they open from here.
      </p>
      <Field label="Project name">
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="WMS upgrade" />
      </Field>
      <Field label="Notion meeting notes link (optional)">
        <input className="input" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.notion.so/…" />
      </Field>
      {bad && <p className="text-sm text-red-600">Links need to start with https://</p>}
      <button className="btn-primary w-full" disabled={!name.trim() || bad} onClick={() => w.saveProject({ name, notes_url: url })}>
        Start the notebook
      </button>
    </section>
  );
}

function Section({ w, project, kind }: { w: WorkApi; project: BaProject; kind: BaKind }) {
  const meta = BA_SECTIONS.find((s) => s.kind === kind)!;
  const [title, setTitle] = useState("");
  const [who, setWho] = useState("");
  const [edit, setEdit] = useState<BaItem | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const all = w.items.filter((i) => i.project_id === project.id && i.kind === kind);
  const closed = (i: BaItem) =>
    i.status === "dropped" || (kind === "question" && i.status === "answered") || (kind === "requirement" && i.status === "done");
  const list = showClosed ? all : all.filter((i) => !closed(i));
  const nClosed = all.filter(closed).length;
  const add = async () => {
    if (!title.trim()) return;
    if (!(await w.saveItem({ project_id: project.id, kind, title, who, on_date: kind === "decision" ? w.today : null }))) {
      setTitle("");
      setWho("");
    }
  };
  const placeholder = {
    question: "Does receiving need lot tracking at the dock?",
    decision: "Go-live moves to March",
    requirement: "Pick tickets print by zone",
    stakeholder: "Name",
  }[kind];
  return (
    <section className="card p-4" aria-label={meta.title}>
      <div className="mb-2 flex items-center gap-2">
        <H2>
          {meta.title} · {all.length - nClosed}
        </H2>
        {nClosed > 0 && (
          <button className="ml-auto text-xs text-stone-500 underline" onClick={() => setShowClosed(!showClosed)}>
            {showClosed ? "Hide closed" : `Show ${nClosed} closed`}
          </button>
        )}
      </div>
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {list.map((i) => (
          <Item key={i.id} w={w} item={i} onEdit={() => setEdit(i)} />
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap gap-1 md:flex-nowrap">
        <input
          className="input min-w-0 basis-full md:basis-auto md:flex-[2]"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          placeholder={placeholder}
          aria-label={`New ${kind}`}
        />
        <input
          className="input min-w-0 flex-1"
          value={who}
          onChange={(e) => setWho(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          placeholder={meta.whoLabel}
          aria-label={meta.whoLabel}
        />
        <button className="btn-outline" onClick={add} disabled={!title.trim()}>
          Add
        </button>
      </div>
      {edit && <ItemSheet w={w} item={edit} onClose={() => setEdit(null)} />}
    </section>
  );
}

function Item({ w, item, onEdit }: { w: WorkApi; item: BaItem; onEdit: () => void }) {
  const task = w.qTasks.find((t) => t.ba_item_id === item.id);
  const meta = BA_SECTIONS.find((s) => s.kind === item.kind)!;
  return (
    <li className="flex min-h-12 items-center gap-2 py-2">
      <button className="min-w-0 flex-1 text-left" onClick={onEdit}>
        <span className="block">{item.title}</span>
        <span className="flex flex-wrap gap-x-2 text-xs text-stone-500">
          {item.who && <span>{item.kind === "decision" ? `by ${item.who}` : item.kind === "question" ? `ask ${item.who}` : item.who}</span>}
          {item.on_date && <span className="tnum">{prettyDate(item.on_date, w.today)}</span>}
          {item.details && <span className="truncate">{item.details}</span>}
        </span>
      </button>
      {meta.statuses.length > 1 && (
        <span className={`rounded px-1.5 py-0.5 text-xs ${STATUS_STYLE[item.status] ?? ""}`}>{item.status}</span>
      )}
      {item.kind === "question" && item.status === "open" && !task && (
        <button className="btn-ghost shrink-0 text-sm" onClick={() => w.questionToTask(item)} aria-label={`Make a task: ${item.title}`}>
          → Task
        </button>
      )}
      {item.kind === "question" && task && item.status !== "answered" && (
        <span className="shrink-0 text-xs text-blue-700 dark:text-blue-300">{task.status === "done" ? "Task done ✓" : "On your list"}</span>
      )}
    </li>
  );
}

function ItemSheet({ w, item, onClose }: { w: WorkApi; item: BaItem; onClose: () => void }) {
  const meta = BA_SECTIONS.find((s) => s.kind === item.kind)!;
  const [title, setTitle] = useState(item.title);
  const [details, setDetails] = useState(item.details ?? "");
  const [who, setWho] = useState(item.who ?? "");
  const [onDate, setOnDate] = useState(item.on_date ?? "");
  const [status, setStatus] = useState(item.status);
  const detailsLabel = { question: "Answer", decision: "Why / notes", requirement: "Details", stakeholder: "Role / what they care about" }[
    item.kind
  ];
  return (
    <Sheet open onClose={onClose} title={meta.title.replace(/s$/, "").replace(/^Open q/, "Q")}>
      <div className="space-y-3">
        <Field
          label={
            item.kind === "stakeholder"
              ? "Name"
              : item.kind === "decision"
                ? "What was decided"
                : item.kind === "question"
                  ? "Question"
                  : "Requirement"
          }
        >
          <input className="input" value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label={meta.whoLabel}>
          <input className="input" value={who} maxLength={120} onChange={(e) => setWho(e.target.value)} />
        </Field>
        <Field label={detailsLabel}>
          <textarea className="input min-h-20" value={details} maxLength={4000} onChange={(e) => setDetails(e.target.value)} />
        </Field>
        {meta.dateLabel && (
          <Field label={meta.dateLabel}>
            <input className="input" type="date" value={onDate} onChange={(e) => setOnDate(e.target.value)} />
          </Field>
        )}
        {meta.statuses.length > 1 && (
          <Group label="Status">
            <div className="flex flex-wrap gap-1">
              {meta.statuses.map((s) => (
                <Chip
                  key={s}
                  on={status === s}
                  onClick={() => {
                    setStatus(s);
                    if (s === "answered" && !onDate) setOnDate(w.today);
                  }}
                >
                  {s}
                </Chip>
              ))}
            </div>
          </Group>
        )}
        <div className="flex gap-2">
          <button
            className="btn-ghost text-red-600"
            onClick={async () => {
              await w.deleteItem(item.id);
              onClose();
            }}
          >
            Delete
          </button>
          <button
            className="btn-primary flex-1"
            disabled={!title.trim()}
            onClick={async () => {
              const err = await w.saveItem({ ...item, title, details, who, on_date: onDate || null, status });
              if (!err) onClose();
            }}
          >
            Save
          </button>
        </div>
      </div>
    </Sheet>
  );
}

function ProjectSheet({
  w,
  project,
  onClose,
  onSaved,
}: {
  w: WorkApi;
  project: Partial<BaProject>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(project.name ?? "");
  const [url, setUrl] = useState(project.notes_url ?? "");
  const [active, setActive] = useState(project.active ?? true);
  const bad = url.trim() !== "" && !/^https:\/\//.test(url.trim());
  return (
    <Sheet open onClose={onClose} title={project.id ? "Project" : "New project"}>
      <div className="space-y-3">
        <Field label="Project name">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Notion meeting notes link">
          <input className="input" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.notion.so/…" />
        </Field>
        {bad && <p className="text-sm text-red-600">Links need to start with https://</p>}
        {project.id && (
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" className="h-5 w-5" checked={!active} onChange={(e) => setActive(!e.target.checked)} />
            This project is finished
          </label>
        )}
        <div className="flex gap-2">
          {project.id && (
            <button
              className="btn-ghost text-red-600"
              onClick={async () => {
                if (!confirm(`Delete ${project.name} and everything in it?`)) return;
                await w.deleteProject(project.id!);
                onSaved();
                onClose();
              }}
            >
              Delete
            </button>
          )}
          <button
            className="btn-primary flex-1"
            disabled={!name.trim() || bad}
            onClick={async () => {
              const err = await w.saveProject({ id: project.id, name, notes_url: url, active });
              if (!err) {
                onSaved();
                onClose();
              }
            }}
          >
            Save
          </button>
        </div>
      </div>
    </Sheet>
  );
}
