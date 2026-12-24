"use client";
import { ScheduleTab } from "./Schedule";
import { useEffect, useState, type ReactNode } from "react";
import { Sheet } from "@/components/Sheet";
import { Learning } from "./Learning";
import { Oncall } from "./Oncall";
import { ProjectNotebook } from "./Project";
import { useWork, type WorkApi } from "./useWork";
import { WeekRecap } from "./WeekRecap";
import { Wins } from "./Wins";

type Tab = "wins" | "week" | "oncall" | "project" | "learn" | "schedule";
const TABS: [Tab, string, string][] = [
  ["wins", "Wins", "Wins"],
  ["week", "Week recap", "Week"],
  ["oncall", "On-call log", "On-call"],
  ["project", "Projects", "Projects"],
  ["learn", "Learning", "Learn"],
  ["schedule", "Schedule", "Schedule"],
];

export const H2 = ({ children }: { children: ReactNode }) => (
  <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{children}</h2>
);

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-stone-500">{label}</span>
      {children}
    </label>
  );
}

/** A labelled group of buttons (a <label> would hand its text to the first button). */
export function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <span className="mb-1 block text-sm text-stone-500">{label}</span>
      {children}
    </div>
  );
}

export function Chip({ on, onClick, children, label }: { on: boolean; onClick: () => void; children: ReactNode; label?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      onClick={onClick}
      className={`min-h-11 rounded-full border px-3 text-sm ${on ? "border-blue-600 bg-blue-600 text-white" : "border-stone-300 dark:border-stone-700"}`}
    >
      {children}
    </button>
  );
}

/** Copy text, then show "Copied" on the button for a moment. */
export function CopyButton({ text, label, className = "btn-outline" }: { text: () => string; label: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text());
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          /* clipboard blocked: nothing to do */
        }
      }}
    >
      {copied ? "Copied ✓" : label}
    </button>
  );
}

export function WorkView() {
  const w = useWork();
  const [tab, setTab] = useState<Tab>("wins");
  // /work?tab=schedule (from Today's Plan my day) opens that tab.
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    const id = setTimeout(() => {
      if (TABS.some(([x]) => x === t)) setTab(t as Tab);
    }, 0);
    return () => clearTimeout(id);
  }, []);
  const [links, setLinks] = useState(false);
  const s = w.settings;
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-bold tracking-tight md:text-3xl">Work</h1>
        {s?.work_page_url && (
          <a className="btn-ghost text-sm" href={s.work_page_url} target="_blank" rel="noreferrer">
            Work page ↗
          </a>
        )}
        {s?.one_on_one_url && (
          <a className="btn-ghost text-sm" href={s.one_on_one_url} target="_blank" rel="noreferrer">
            1:1 notes ↗
          </a>
        )}
        {s?.meeting_notes_url && (
          <a className="btn-outline text-sm" href={s.meeting_notes_url} target="_blank" rel="noreferrer">
            + Work note
          </a>
        )}
        <button className="btn-ghost text-sm" onClick={() => setLinks(true)}>
          {s?.work_page_url || s?.meeting_notes_url ? "Links" : "Add Notion links"}
        </button>
      </div>
      <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Work sections">
        {TABS.map(([id, label, short]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            aria-label={label}
            onClick={() => setTab(id)}
            className={`btn shrink-0 px-3 md:px-4 ${tab === id ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "text-stone-600 dark:text-stone-400"}`}
          >
            <span className="md:hidden">{short}</span>
            <span className="hidden md:inline">{label}</span>
          </button>
        ))}
      </div>
      {!w.loaded ? (
        <p className="text-stone-500">Loading…</p>
      ) : tab === "wins" ? (
        <Wins w={w} onLinks={() => setLinks(true)} />
      ) : tab === "week" ? (
        <WeekRecap w={w} />
      ) : tab === "oncall" ? (
        <Oncall w={w} />
      ) : tab === "schedule" ? (
        <ScheduleTab />
      ) : tab === "project" ? (
        <ProjectNotebook w={w} />
      ) : (
        <Learning w={w} />
      )}
      <p className="text-xs text-stone-500">
        Work stays here: it&apos;s never shared, and Claude only sees the wins you pick for résumé bullets.
      </p>
      {links && <LinksSheet w={w} onClose={() => setLinks(false)} />}
    </div>
  );
}

function LinksSheet({ w, onClose }: { w: WorkApi; onClose: () => void }) {
  const s = w.settings;
  const [manager, setManager] = useState(s?.manager ?? "");
  const [work, setWork] = useState(s?.work_page_url ?? "");
  const [oneOnOne, setOneOnOne] = useState(s?.one_on_one_url ?? "");
  const [notes, setNotes] = useState(s?.meeting_notes_url ?? "");
  const [jobHunt, setJobHunt] = useState(s?.job_hunt_url ?? "");
  const [error, setError] = useState<string | null>(null);
  const url = (v: string) => v.trim() || null;
  const bad = [work, oneOnOne, notes, jobHunt].some((v) => v.trim() && !/^https:\/\//.test(v.trim()));
  return (
    <Sheet open onClose={onClose} title="Work links">
      <div className="space-y-3">
        <Field label="Your 1:1 is with">
          <input className="input" value={manager} onChange={(e) => setManager(e.target.value)} placeholder="Your manager's name" />
        </Field>
        <p className="text-sm text-stone-500">Notion pages open in Notion. The app only reads titles and dates of meeting notes and docs linked to a project, to list them there.</p>
        <Field label="Work page (Notion)">
          <input
            className="input"
            type="url"
            value={work}
            onChange={(e) => setWork(e.target.value)}
            placeholder="https://www.notion.so/…"
          />
        </Field>
        <Field label="1:1 notes (Notion)">
          <input
            className="input"
            type="url"
            value={oneOnOne}
            onChange={(e) => setOneOnOne(e.target.value)}
            placeholder="https://www.notion.so/…"
          />
        </Field>
        <Field label="Meeting notes database (for + Work note)">
          <input
            className="input"
            type="url"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="https://www.notion.so/…"
          />
        </Field>
        <Field label="Job Hunt (where résumé bullets go)">
          <input className="input" type="url" value={jobHunt} onChange={(e) => setJobHunt(e.target.value)} placeholder="https://…" />
        </Field>
        {bad && <p className="text-sm text-red-600">Links need to start with https://</p>}
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button
          className="btn-primary w-full"
          disabled={bad}
          onClick={async () => {
            const err = await w.saveSettings({
              manager: manager.trim() || null,
              work_page_url: url(work),
              one_on_one_url: url(oneOnOne),
              meeting_notes_url: url(notes),
              job_hunt_url: url(jobHunt),
            });
            if (err) setError(err);
            else onClose();
          }}
        >
          Save
        </button>
      </div>
    </Sheet>
  );
}
