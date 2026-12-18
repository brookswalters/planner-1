"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useData } from "@/components/DataProvider";
import { WithPicker } from "@/components/play/VideoGames";
import { Sheet } from "@/components/Sheet";
import {
  KIND_LABEL,
  MEDIA_KINDS,
  letterboxdRows,
  mediaStats,
  stars,
  LETTERBOXD_USER,
  type Media,
  type MediaKind,
  type MediaRow,
  type MediaStatus,
} from "@/lib/media";
import { supabaseBrowser } from "@/lib/supabase/client";
import { prettyDate } from "@/lib/time";
import { Chip, Field, Group, H2, PersonalPage, usePeopleNames } from "./shared";

type Settings = {
  letterboxd_user: string | null;
  last_sync_at: string | null;
  last_sync_added: number | null;
  last_sync_error: string | null;
};
const STATUS_TABS: [MediaStatus, string][] = [
  ["want", "Want"],
  ["watching", "In progress"],
  ["done", "Done"],
  ["dropped", "Dropped"],
];
const PAGE = 60;

function useMedia() {
  const [supabase] = useState(supabaseBrowser);
  const { userId } = useData();
  const [items, setItems] = useState<Media[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loaded, setLoaded] = useState(false);
  const load = useCallback(async () => {
    if (!userId) return;
    const all: Media[] = [];
    // Page through: a Letterboxd history can run to thousands of films.
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from("media")
        .select("*")
        .order("watched_on", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
        .range(from, from + 999);
      if (error || !data) break;
      all.push(...(data as Media[]).map((m) => ({ ...m, rating: m.rating === null ? null : Number(m.rating) })));
      if (data.length < 1000) break;
    }
    const { data: s } = await supabase
      .from("media_settings")
      .select("letterboxd_user, last_sync_at, last_sync_added, last_sync_error")
      .maybeSingle();
    setItems(all);
    setSettings((s as Settings | null) ?? null);
    setLoaded(true);
  }, [supabase, userId]);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);
  return { supabase, items, settings, loaded, load };
}
type MediaApi = ReturnType<typeof useMedia>;

export function MediaView() {
  const m = useMedia();
  const { today } = useData();
  const [kind, setKind] = useState<MediaKind | null>(null);
  const [status, setStatus] = useState<MediaStatus>("want");
  const [rec, setRec] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [edit, setEdit] = useState<Partial<Media> | null>(null);

  const stats = mediaStats(m.items, +today.slice(0, 4));
  const recommenders = [...new Set(m.items.map((x) => x.recommended_by).filter((x): x is string => !!x))];
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return m.items.filter(
      (x) =>
        x.status === status &&
        (!kind || x.kind === kind) &&
        (!rec || x.recommended_by === rec) &&
        words.every((w) => `${x.title} ${x.creator ?? ""} ${x.year ?? ""}`.toLowerCase().includes(w)),
    );
  }, [m.items, status, kind, rec, q]);
  const quickDone = async (x: Media) => {
    await m.supabase.from("media").update({ status: "done", watched_on: today, updated_at: new Date().toISOString() }).eq("id", x.id);
    await m.load();
  };

  return (
    <PersonalPage
      title="Watch & read"
      action={
        <button className="btn-primary" onClick={() => setEdit({ kind: kind ?? "movie", status: "want" })}>
          + Add
        </button>
      }
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="min-w-0 space-y-3">
          <section className="grid grid-cols-4 gap-2" aria-label={`${today.slice(0, 4)} so far`}>
            {(
              [
                ["Movies", stats.movies],
                ["Shows", stats.shows],
                ["Books", stats.books],
                ["On the list", stats.want],
              ] as [string, number][]
            ).map(([l, n]) => (
              <div key={l} className="card p-3">
                <div className="tnum text-xl font-semibold">{n}</div>
                <div className="text-xs text-stone-500">{l === "On the list" ? l : `${l} in ${today.slice(0, 4)}`}</div>
              </div>
            ))}
          </section>
          <div className="-mx-1 flex gap-1 overflow-x-auto px-1" role="tablist" aria-label="Status">
            {STATUS_TABS.map(([s, l]) => (
              <button
                key={s}
                role="tab"
                aria-selected={status === s}
                onClick={() => {
                  setStatus(s);
                  setLimit(PAGE);
                }}
                className={`btn shrink-0 px-3 ${status === s ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "text-stone-600 dark:text-stone-400"}`}
              >
                {l}
                <span className="tnum ml-1 text-xs opacity-70">
                  {m.items.filter((x) => x.status === s && (!kind || x.kind === kind)).length}
                </span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <div className="flex flex-wrap gap-1" role="group" aria-label="Kind">
              <Chip on={kind === null} onClick={() => setKind(null)}>
                All
              </Chip>
              {MEDIA_KINDS.map((k) => (
                <Chip key={k} on={kind === k} onClick={() => setKind(kind === k ? null : k)}>
                  {KIND_LABEL[k].emoji} {KIND_LABEL[k].one}s
                </Chip>
              ))}
            </div>
            {recommenders.map((r) => (
              <Chip key={r} on={rec === r} onClick={() => setRec(rec === r ? null : r)}>
                From {r}
              </Chip>
            ))}
            <input
              className="input ml-auto w-full sm:w-56"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search titles"
              aria-label="Search titles"
            />
          </div>
          {m.loaded && shown.length === 0 && (
            <p className="card p-4 text-stone-500">
              {m.items.length === 0 ? "Nothing here yet. Add a movie, show or book, or bring in your Letterboxd history." : "Nothing here."}
            </p>
          )}
          <ul className="card divide-y divide-stone-100 dark:divide-stone-800" aria-label="Titles">
            {shown.slice(0, limit).map((x) => (
              <li key={x.id} className="flex min-h-14 items-center gap-3 px-4 py-2">
                <span aria-hidden className="text-xl">
                  {KIND_LABEL[x.kind].emoji}
                </span>
                <button className="min-w-0 flex-1 text-left" onClick={() => setEdit(x)}>
                  <span className="font-medium">{x.title}</span>
                  {x.year && <span className="tnum text-stone-500"> ({x.year})</span>}
                  <span className="flex flex-wrap gap-x-2 text-xs text-stone-500">
                    {x.rating ? (
                      <span className="text-amber-600" aria-label={`${x.rating} stars`}>
                        {stars(x.rating)}
                      </span>
                    ) : null}
                    {x.watched_on && x.status === "done" && (
                      <span className="tnum">
                        {prettyDate(x.watched_on, today)}
                        {x.watched_on.slice(0, 4) !== today.slice(0, 4) ? `, ${x.watched_on.slice(0, 4)}` : ""}
                      </span>
                    )}
                    {x.rewatch && <span>↻ rewatch</span>}
                    {x.creator && <span>{x.creator}</span>}
                    {x.recommended_by && <span className="text-green-700 dark:text-green-400">from {x.recommended_by}</span>}
                  </span>
                </button>
                {x.status === "want" || x.status === "watching" ? (
                  <button className="btn-ghost shrink-0 text-sm" onClick={() => quickDone(x)} aria-label={`Done: ${x.title}`}>
                    ✓ {KIND_LABEL[x.kind].done}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          {shown.length > limit && (
            <button className="btn-ghost w-full" onClick={() => setLimit(limit + PAGE * 3)}>
              Show more ({shown.length - limit})
            </button>
          )}
        </div>
        <Letterboxd m={m} />
      </div>
      {edit && <MediaSheet m={m} item={edit} onClose={() => setEdit(null)} />}
    </PersonalPage>
  );
}

// ---- Letterboxd --------------------------------------------------------------------------------

async function readExport(files: FileList): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const f of Array.from(files)) {
    if (/\.zip$/i.test(f.name)) {
      const { unzipSync, strFromU8 } = await import("fflate");
      const all = unzipSync(new Uint8Array(await f.arrayBuffer()), { filter: (e) => /\.csv$/i.test(e.name) });
      for (const [name, data] of Object.entries(all)) out[name] = strFromU8(data);
    } else if (/\.csv$/i.test(f.name)) out[f.name] = await f.text();
  }
  return out;
}

function Letterboxd({ m }: { m: MediaApi }) {
  const { userId } = useData();
  const s = m.settings;
  const [user, setUser] = useState(s?.letterboxd_user ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const saveUser = async () => {
    const u = user.trim().replace(/^@/, "");
    if (u && !LETTERBOXD_USER.test(u)) return setMsg("Usernames are letters, numbers and _ only.");
    await m.supabase
      .from("media_settings")
      .upsert({ letterboxd_user: u || null, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    await m.load();
    setMsg(u ? "Saved. New diary entries come in every morning." : "Letterboxd sync is off.");
  };
  const sync = async () => {
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/media/letterboxd", { method: "POST" });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    await m.load();
    setMsg(res.ok ? (json.added ? `${json.added} new from your diary.` : "Already up to date.") : (json.error ?? "Sync failed."));
  };
  const importFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setMsg("Reading your export…");
    try {
      const rows = letterboxdRows(await readExport(files));
      if (!rows.length) throw new Error("No films found. Pick the zip from Letterboxd (or its CSV files).");
      // Don't move anything back to "want" that's already watched or in progress here.
      const notWant = new Set(
        m.items.filter((x) => x.kind === "movie" && x.status !== "want").map((x) => `${x.title.toLowerCase()}|${x.year ?? ""}`),
      );
      const keep = rows.filter((r) => r.status !== "want" || !notWant.has(`${r.title.toLowerCase()}|${r.year ?? ""}`));
      const now = new Date().toISOString();
      for (let i = 0; i < keep.length; i += 500) {
        // Bulk upserts fill columns a row doesn't send with null, so the owner goes in explicitly.
        const chunk: (MediaRow & { updated_at: string; user_id: string | null })[] = keep
          .slice(i, i + 500)
          .map((r) => ({
            rating: null,
            watched_on: null,
            rewatch: false,
            review: null,
            letterboxd_uri: null,
            ...r,
            user_id: userId,
            updated_at: now,
          }));
        const { error } = await m.supabase.from("media").upsert(chunk, { onConflict: "user_id,kind,title,year" });
        if (error) throw new Error(error.message);
      }
      const watched = keep.filter((r) => r.status === "done").length;
      setMsg(`Imported ${watched} watched film${watched === 1 ? "" : "s"} and ${keep.length - watched} on your watchlist.`);
      await m.load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card space-y-3 p-4" aria-label="Letterboxd">
      <H2>Letterboxd</H2>
      <div className="flex gap-1">
        <input
          className="input min-w-0 flex-1"
          value={user}
          onChange={(e) => setUser(e.target.value)}
          placeholder="Your username"
          aria-label="Letterboxd username"
          autoCapitalize="none"
        />
        <button className="btn-outline" onClick={saveUser}>
          Save
        </button>
      </div>
      {s?.letterboxd_user && (
        <div className="flex items-center gap-2">
          <button className="btn-outline" onClick={sync} disabled={busy}>
            Sync now
          </button>
          <span className="text-xs text-stone-500">
            {s.last_sync_at
              ? `Last synced ${prettyDate(s.last_sync_at.slice(0, 10))}${s.last_sync_error ? `: ${s.last_sync_error}` : ""}`
              : "Syncs every morning"}
          </span>
        </div>
      )}
      <label className="block">
        <span className="mb-1 block text-sm text-stone-500">Bring in your whole history (and watchlist)</span>
        <input
          type="file"
          accept=".zip,.csv"
          multiple
          disabled={busy}
          onChange={(e) => importFiles(e.target.files)}
          aria-label="Letterboxd export"
          className="block min-h-11 w-full py-2 text-sm"
        />
      </label>
      <p className="text-xs text-stone-500">
        On Letterboxd: Settings → Import &amp; Export → Export your data. Pick the zip here. Re-import any time to pick up watchlist
        changes; the daily sync reads your public diary feed.
      </p>
      {msg && (
        <p className="text-sm" role="status">
          {msg}
        </p>
      )}
    </section>
  );
}

// ---- Add / edit ---------------------------------------------------------------------------------

function MediaSheet({ m, item, onClose }: { m: MediaApi; item: Partial<Media>; onClose: () => void }) {
  const { today, userId } = useData();
  const people = usePeopleNames();
  const [kind, setKind] = useState<MediaKind>(item.kind ?? "movie");
  const [title, setTitle] = useState(item.title ?? "");
  const [year, setYear] = useState(item.year ? String(item.year) : "");
  const [creator, setCreator] = useState(item.creator ?? "");
  const [status, setStatus] = useState<MediaStatus>(item.status ?? "want");
  const [rating, setRating] = useState<number | null>(item.rating ?? null);
  const [watched, setWatched] = useState(item.watched_on ?? "");
  const [rewatch, setRewatch] = useState(item.rewatch ?? false);
  const [review, setReview] = useState(item.review ?? "");
  const [recBy, setRecBy] = useState(item.recommended_by ?? "");
  const [night, setNight] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const L = KIND_LABEL[kind];

  const save = async () => {
    const y = Number(year);
    const row = {
      kind,
      title: title.trim(),
      year: Number.isInteger(y) && y >= 1870 && y <= 2100 ? y : null,
      creator: creator.trim() || null,
      status,
      rating,
      watched_on: status === "done" ? watched || today : watched || null,
      rewatch,
      review: review.trim() || null,
      recommended_by: recBy.trim() || null,
      updated_at: new Date().toISOString(),
    };
    const { data, error } = item.id
      ? await m.supabase.from("media").update(row).eq("id", item.id).select("id").single()
      : await m.supabase.from("media").insert(row).select("id").single();
    if (error) return setError(error.code === "23505" ? `${title.trim()} is already on your list.` : error.message);
    if (night && status === "done") {
      await m.supabase.from("memories").insert({
        user_id: userId,
        kind: "other",
        title: `Movie night: ${row.title}`,
        happened_on: row.watched_on ?? today,
        people: night,
        rating: rating ? Math.max(1, Math.min(5, Math.round(rating))) : null,
        details: { source: "media", media_id: data.id },
      });
    }
    await m.load();
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title={item.id ? (item.title ?? "Edit") : "Add to your list"}>
      <div className="space-y-3">
        <Group label="Kind">
          <div className="flex flex-wrap gap-1">
            {MEDIA_KINDS.map((k) => (
              <Chip key={k} on={kind === k} onClick={() => setKind(k)}>
                {KIND_LABEL[k].emoji} {KIND_LABEL[k].one}
              </Chip>
            ))}
          </div>
        </Group>
        <div className="grid grid-cols-[1fr_6rem] gap-2">
          <Field label="Title">
            <input className="input" value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} autoFocus={!item.id} />
          </Field>
          <Field label="Year">
            <input
              className="input"
              inputMode="numeric"
              value={year}
              onChange={(e) => setYear(e.target.value.replace(/\D/g, "").slice(0, 4))}
            />
          </Field>
        </div>
        {kind !== "movie" && (
          <Field label={kind === "book" ? "Author" : "Network / service"}>
            <input className="input" value={creator} maxLength={200} onChange={(e) => setCreator(e.target.value)} />
          </Field>
        )}
        <Group label="Status">
          <div className="flex flex-wrap gap-1">
            {(
              [
                ["want", L.want],
                ["watching", L.doing],
                ["done", L.done],
                ["dropped", "Dropped"],
              ] as [MediaStatus, string][]
            ).map(([s, l]) => (
              <Chip key={s} on={status === s} onClick={() => setStatus(s)}>
                {l}
              </Chip>
            ))}
          </div>
        </Group>
        <Group label="Recommended by">
          <div className="flex flex-wrap items-center gap-1">
            {people.slice(0, 6).map((p) => (
              <Chip key={p} on={recBy === p} onClick={() => setRecBy(recBy === p ? "" : p)}>
                {p}
              </Chip>
            ))}
            <input
              className="input w-40"
              value={recBy}
              maxLength={80}
              onChange={(e) => setRecBy(e.target.value)}
              placeholder="Anyone"
              aria-label="Recommended by (name)"
            />
          </div>
        </Group>
        {(status === "done" || status === "dropped") && (
          <>
            <Group label="Rating">
              <div className="flex flex-wrap gap-1">
                {[1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map((r) => (
                  <Chip key={r} on={rating === r} onClick={() => setRating(rating === r ? null : r)} label={`${r} stars`}>
                    {stars(r)}
                  </Chip>
                ))}
              </div>
            </Group>
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label={kind === "book" ? "Finished on" : "Watched on"}>
                <input
                  className="input"
                  type="date"
                  value={watched || (status === "done" ? today : "")}
                  max={today}
                  onChange={(e) => setWatched(e.target.value)}
                />
              </Field>
              <label className="flex min-h-11 items-center gap-2 self-end">
                <input type="checkbox" className="h-5 w-5" checked={rewatch} onChange={(e) => setRewatch(e.target.checked)} />
                {kind === "book" ? "Reread" : "Rewatch"}
              </label>
            </div>
            <Field label="Your thoughts">
              <textarea className="input min-h-20" value={review} maxLength={20000} onChange={(e) => setReview(e.target.value)} />
            </Field>
          </>
        )}
        {status === "done" && kind !== "book" && (
          <div className="rounded-xl border border-stone-200 p-3 dark:border-stone-700">
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={night !== null}
                onChange={(e) => setNight(e.target.checked ? (recBy ? [recBy] : []) : null)}
              />
              Save a movie night to Memories
            </label>
            {night !== null && (
              <Group label="Watched with">
                <WithPicker people={people} value={night} onChange={setNight} />
              </Group>
            )}
          </div>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-2">
          {item.id && (
            <button
              className="btn-ghost text-red-600"
              onClick={async () => {
                await m.supabase.from("media").delete().eq("id", item.id!);
                await m.load();
                onClose();
              }}
            >
              Delete
            </button>
          )}
          <button className="btn-primary flex-1" disabled={!title.trim()} onClick={save}>
            Save
          </button>
        </div>
      </div>
    </Sheet>
  );
}
