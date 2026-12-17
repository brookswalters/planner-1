"use client";
import { useCallback, useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";

type Source = { id: string; name: string; missing: string[] };
type Settings = {
  enabled: boolean;
  data_source_id: string | null;
  data_source_name: string | null;
  last_push_at: string | null;
  last_pull_at: string | null;
  last_error: string | null;
  last_error_at: string | null;
  pushed: number;
  pulled: number;
  meetings_ds?: string | null;
  meetings_ds_name?: string | null;
  oneonone_ds?: string | null;
  oneonone_ds_name?: string | null;
  docs_ds?: string | null;
  docs_ds_name?: string | null;
};
type Status = {
  configured: boolean;
  settings: Settings | null;
  takenByOther: boolean;
  sources?: Source[];
  error?: string;
  /** The Projects database's name when projects sync, "share" when it isn't connected yet. */
  projects?: string | null;
};

function ago(iso: string | null) {
  if (!iso) return "not yet";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} hr ago` : new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** Two-way sync of Work tasks with the Notion Tasks database (only Work; nothing else goes to Notion). */
export function NotionCard() {
  const { refresh } = useData();
  const [status, setStatus] = useState<Status | null>(null);
  const [pick, setPick] = useState<string>("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async (sources = false) => {
    const r = await fetch(`/api/notion${sources ? "?sources=1" : ""}`);
    if (!r.ok) return;
    const j = (await r.json()) as Status;
    setStatus(j);
    if (j.sources?.length) {
      const best = j.sources.find((s) => !s.missing.length && /tasks/i.test(s.name)) ?? j.sources.find((s) => !s.missing.length);
      setPick((p) => p || best?.id || "");
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(() => load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  const act = async (action: "enable" | "disable" | "sync", label: string) => {
    setBusy(label);
    setMsg(null);
    try {
      const r = await fetch("/api/notion", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, data_source_id: pick }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setMsg(j.error ?? "Something went wrong.");
      else if (j.results?.[0]?.error) setMsg(j.results[0].error);
      else if (j.results?.[0]) setMsg(`Synced: ${j.results[0].pushed} sent to Notion, ${j.results[0].pulled} brought in.`);
      await load();
      await refresh();
    } finally {
      setBusy(null);
    }
  };

  const s = status?.settings;
  const on = !!s?.enabled;
  return (
    <section className="card p-4" aria-label="Notion">
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">Notion</h2>
      {!status ? (
        <p className="text-stone-500">Loading…</p>
      ) : !status.configured ? (
        <p className="text-stone-600 dark:text-stone-400">
          Add <code>NOTION_TOKEN</code> (your Notion integration&apos;s secret) in Vercel and redeploy to sync your Work tasks with Notion.
        </p>
      ) : status.takenByOther && !on ? (
        <p className="text-stone-600 dark:text-stone-400">Notion sync is on for another account.</p>
      ) : on ? (
        <div className="space-y-2">
          <p className="text-stone-600 dark:text-stone-400">
            Work tasks sync with <strong>{s.data_source_name ?? "your Notion tasks"}</strong>: new and changed ones go to Notion within a
            minute, and Work tasks you add or change in Notion come in every 15 minutes. Other areas never go to Notion.
          </p>
          {status.projects === "share" ? (
            <p className="text-sm text-stone-600 dark:text-stone-400">
              To sync projects too, open your Projects database in Notion → ⋯ → Connections and add your integration.
            </p>
          ) : status.projects ? (
            <p className="text-sm text-stone-600 dark:text-stone-400">
              Projects sync with <strong>{status.projects}</strong>: every project there shows up in Work (ones marked Done there show as done), and a Work project that isn&apos;t in Notion yet is added there.
            </p>
          ) : null}
          <p className="text-sm text-stone-500">
            Last sent {ago(s.last_push_at)} · last checked Notion {ago(s.last_pull_at)}
          </p>
          {s.last_error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300" role="alert">
              {s.last_error}
            </p>
          )}
          <WorkPages settings={s} onSaved={() => load()} />
          <div className="flex flex-wrap gap-2">
            <button className="btn-outline" disabled={!!busy} onClick={() => act("sync", "sync")}>
              {busy === "sync" ? "Syncing…" : "Sync now"}
            </button>
            <button className="btn-ghost text-stone-500" disabled={!!busy} onClick={() => act("disable", "off")}>
              Turn off
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-stone-600 dark:text-stone-400">
            Sync your <strong>Work</strong> tasks with your Notion Tasks database, both ways. Personal, Pet care, Money and the rest stay in
            the app.
          </p>
          {!status.sources ? (
            <button
              className="btn-outline"
              disabled={!!busy}
              onClick={async () => {
                setBusy("find");
                await load(true);
                setBusy(null);
              }}
            >
              {busy === "find" ? "Looking…" : "Connect Notion"}
            </button>
          ) : status.sources.length === 0 ? (
            <p className="text-sm text-stone-600 dark:text-stone-400">
              {status.error ??
                "Notion didn't share any databases yet. In Notion, open your Tasks database → ⋯ → Connections → add Life Hub, then try again."}
            </p>
          ) : (
            <fieldset className="space-y-1">
              <legend className="mb-1 text-sm text-stone-500">Which Notion database?</legend>
              {status.sources.map((src) => (
                <label key={src.id} className="flex min-h-11 items-center gap-2">
                  <input
                    type="radio"
                    name="notion-db"
                    value={src.id}
                    checked={pick === src.id}
                    disabled={!!src.missing.length}
                    onChange={() => setPick(src.id)}
                  />
                  <span>{src.name}</span>
                  {src.missing.length > 0 && <span className="text-sm text-stone-400">(needs {src.missing.join(", ")})</span>}
                </label>
              ))}
            </fieldset>
          )}
          {status.sources && status.sources.length > 0 && (
            <button className="btn-primary" disabled={!pick || !!busy} onClick={() => act("enable", "enable")}>
              {busy === "enable" ? "Turning on…" : "Turn on Work sync"}
            </button>
          )}
          {s && !s.enabled && s.data_source_name && (
            <p className="text-sm text-stone-500">Was syncing with {s.data_source_name}; turning it back on picks up where it left off.</p>
          )}
        </div>
      )}
      {msg && <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">{msg}</p>}
    </section>
  );
}

const HUB = [
  { key: "meetings_ds", label: "Meeting notes", guess: /meeting/i, use: "“Start notes in Notion” on a work meeting makes a page here." },
  { key: "oneonone_ds", label: "1 on 1s", guess: /1.?on.?1|one.?on.?one/i, use: "“Start 1 on 1 page” makes a page here with your topics and wins." },
  { key: "docs_ds", label: "Documents", guess: /doc/i, use: "Documents linked to a project show on that project in Work." },
] as const;
type HubKey = (typeof HUB)[number]["key"];

/** Pick the Notion databases for meeting notes, 1 on 1s and documents (only pages the app makes or links to). */
function WorkPages({ settings, onSaved }: { settings: Settings; onSaved: () => void }) {
  const [sources, setSources] = useState<Source[] | null>(null);
  const [pick, setPick] = useState<Record<HubKey, string>>({ meetings_ds: "", oneonone_ds: "", docs_ds: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const names = HUB.filter((h) => settings[h.key]).map((h) => `${h.label}: ${settings[`${h.key}_name` as const] ?? "connected"}`);

  const open = async () => {
    setBusy(true);
    setMsg(null);
    const r = await fetch("/api/notion?sources=1");
    const j = (await r.json().catch(() => ({}))) as Status;
    setBusy(false);
    const list = (j.sources ?? []).filter((x) => x.id !== settings.data_source_id);
    if (!list.length) {
      setMsg(j.error ?? "Notion didn't share any other databases. In Notion, open the database → ⋯ → Connections → add Life Hub, then try again.");
      return;
    }
    setSources(list);
    const next = { meetings_ds: "", oneonone_ds: "", docs_ds: "" } as Record<HubKey, string>;
    for (const h of HUB) next[h.key] = settings[h.key] ?? list.find((x) => h.guess.test(x.name))?.id ?? "";
    setPick(next);
  };
  const save = async () => {
    setBusy(true);
    setMsg(null);
    const r = await fetch("/api/notion/work", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "hub", ...pick }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setMsg(j.error ?? "Something went wrong.");
    setSources(null);
    setMsg("Saved.");
    onSaved();
  };

  return (
    <div className="rounded-lg border border-stone-200 p-3 dark:border-stone-700" aria-label="Your work pages">
      <div className="text-sm font-medium">Your work pages</div>
      {!sources ? (
        <>
          <p className="text-sm text-stone-600 dark:text-stone-400">
            {names.length
              ? names.join(" · ")
              : "Connect your Meeting Notes, 1 on 1 and Document Hub databases to start notes from a meeting, send 1 on 1 topics to a new page, and see each project's notes and docs."}
          </p>
          <button className="btn-outline mt-2 text-sm" disabled={busy} onClick={open}>
            {busy ? "Looking…" : names.length ? "Change" : "Pick databases"}
          </button>
        </>
      ) : (
        <div className="mt-1 space-y-2">
          {HUB.map((h) => (
            <label key={h.key} className="block text-sm">
              <span className="font-medium">{h.label}</span>
              <select
                className="input mt-1 w-full"
                aria-label={`${h.label} database`}
                value={pick[h.key]}
                onChange={(e) => setPick((p) => ({ ...p, [h.key]: e.target.value }))}
              >
                <option value="">Not used</option>
                {sources.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
              <span className="text-xs text-stone-500">{h.use}</span>
            </label>
          ))}
          <div className="flex gap-2">
            <button className="btn-primary text-sm" disabled={busy} onClick={save}>
              {busy ? "Saving…" : "Save"}
            </button>
            <button className="btn-ghost text-sm" disabled={busy} onClick={() => setSources(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {msg && <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">{msg}</p>}
    </div>
  );
}
