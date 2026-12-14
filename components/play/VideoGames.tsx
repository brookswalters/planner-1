"use client";
import { useState, type DragEvent, type ReactNode } from "react";
import { Sheet } from "@/components/Sheet";
import { hoursLabel, PLATFORMS, totalHours, weekMinutes, type Build, type VideoGame } from "@/lib/play";
import { prettyDate, weekDates } from "@/lib/time";
import { H2 } from "./DailyGames";
import type { VideoApi } from "./usePlay";

// The Our Realm Atlas app (its own project), linked from the Minecraft card when its address is set.
const REALM_ATLAS = process.env.NEXT_PUBLIC_REALM_ATLAS_URL;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-stone-500">{label}</span>
      {children}
    </label>
  );
}

/** A labelled group of buttons (a <label> would hand its text to the first button). */
function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <span className="mb-1 block text-sm text-stone-500">{label}</span>
      {children}
    </div>
  );
}

/** Names to pick from (my People) plus anyone typed in. */
export function WithPicker({ people, value, onChange }: { people: string[]; value: string[]; onChange: (v: string[]) => void }) {
  const [typed, setTyped] = useState("");
  const all = [...new Set([...people, ...value])];
  const toggle = (n: string) => onChange(value.includes(n) ? value.filter((x) => x !== n) : [...value, n]);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {all.map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={value.includes(n)}
            onClick={() => toggle(n)}
            className={`min-h-11 rounded-full border px-4 text-sm ${value.includes(n) ? "border-stone-900 bg-stone-900 text-white dark:border-white dark:bg-white dark:text-stone-900" : "border-stone-300 dark:border-stone-700"}`}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          className="input flex-1"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Someone else"
          aria-label="Someone else"
          maxLength={40}
        />
        <button
          type="button"
          className="btn-outline"
          disabled={!typed.trim()}
          onClick={() => {
            if (!value.includes(typed.trim())) onChange([...value, typed.trim()]);
            setTyped("");
          }}
        >
          Add
        </button>
      </div>
    </div>
  );
}

// ---- Minecraft city ------------------------------------------------------------------------------

export function MinecraftCard({ v }: { v: VideoApi }) {
  const [name, setName] = useState("");
  const [open, setOpen] = useState<Build | null>(null);
  const [showDone, setShowDone] = useState(false);
  const current = v.builds.find((b) => b.status === "current");
  const next = v.builds.filter((b) => b.status === "next");
  const ideas = v.builds.filter((b) => b.status === "idea");
  const done = v.builds.filter((b) => b.status === "done").sort((a, b) => (b.done_on ?? "").localeCompare(a.done_on ?? ""));
  const partner = v.people[0] ? [v.people[0]] : [];

  const Row = ({ b }: { b: Build }) => (
    <li className="flex min-h-12 items-center gap-2">
      <button className="min-w-0 flex-1 truncate text-left" onClick={() => setOpen(b)}>
        {b.name}
      </button>
      {b.status !== "current" && (
        <button className="btn-ghost px-3 text-sm" onClick={() => v.makeCurrent(b)}>
          Build now
        </button>
      )}
    </li>
  );

  return (
    <section className="card space-y-3 border-l-4 border-l-green-700 p-4" aria-label="Minecraft city">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">⛏️ Minecraft city</h2>
        {REALM_ATLAS && (
          <a
            className="text-sm text-stone-500 underline-offset-2 hover:underline"
            href={REALM_ATLAS}
            target="_blank"
            rel="noopener noreferrer"
          >
            Our Realm Atlas ↗
          </a>
        )}
      </div>
      <div className="rounded-xl bg-green-50 p-3 dark:bg-green-950">
        <p className="text-xs font-semibold uppercase tracking-wide text-green-800 dark:text-green-300">Building now</p>
        {current ? (
          <div className="flex items-center gap-2">
            <button className="min-w-0 flex-1 truncate text-left text-lg font-medium" onClick={() => setOpen(current)}>
              {current.name}
            </button>
            <button className="btn-primary" onClick={() => v.finishBuild(current)}>
              Done
            </button>
          </div>
        ) : (
          <p className="text-stone-600 dark:text-stone-400">Nothing yet. Pick one below or add one.</p>
        )}
      </div>
      {next.length > 0 && (
        <div>
          <H2>Next up</H2>
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {next.map((b) => (
              <Row key={b.id} b={b} />
            ))}
          </ul>
        </div>
      )}
      {ideas.length > 0 && (
        <div>
          <H2>Ideas</H2>
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {ideas.map((b) => (
              <Row key={b.id} b={b} />
            ))}
          </ul>
        </div>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          void v.saveBuild({ name: name.trim().slice(0, 120), status: current ? "next" : "current", with_people: partner });
          setName("");
        }}
      >
        <input
          className="input flex-1"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Add a build: lighthouse, train station…"
          aria-label="Add a build"
          maxLength={120}
        />
        <button className="btn-outline" disabled={!name.trim()}>
          Add
        </button>
      </form>
      {done.length > 0 && (
        <div>
          <button
            className="text-sm text-stone-500 underline-offset-2 hover:underline"
            onClick={() => setShowDone((s) => !s)}
            aria-expanded={showDone}
          >
            {done.length} finished build{done.length === 1 ? "" : "s"} (saved to Memories)
          </button>
          {showDone && (
            <ul className="mt-1 space-y-1 text-sm">
              {done.map((b) => (
                <li key={b.id} className="flex justify-between gap-2">
                  <button className="truncate text-left" onClick={() => setOpen(b)}>
                    ✓ {b.name}
                  </button>
                  <span className="shrink-0 text-stone-500">{b.done_on ? prettyDate(b.done_on, v.today) : ""}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {open && <BuildSheet v={v} build={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

function BuildSheet({ v, build, onClose }: { v: VideoApi; build: Build; onClose: () => void }) {
  const [name, setName] = useState(build.name);
  const [notes, setNotes] = useState(build.notes ?? "");
  const [status, setStatus] = useState(build.status);
  const [withP, setWithP] = useState(build.with_people);
  return (
    <Sheet open onClose={onClose} title="Build">
      <div className="space-y-3">
        <Field label="Name">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
        </Field>
        {build.status !== "done" && (
          <Field label="Where it is">
            <select className="input" value={status} onChange={(e) => setStatus(e.target.value as Build["status"])}>
              <option value="current">Building now</option>
              <option value="next">Next up</option>
              <option value="idea">Idea</option>
            </select>
          </Field>
        )}
        <Group label="Building with">
          <WithPicker people={v.people} value={withP} onChange={setWithP} />
        </Group>
        <Field label="Notes (coordinates, materials…)">
          <textarea className="input min-h-20" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <div className="flex flex-wrap gap-2">
          <button
            className="btn-ghost text-red-700"
            onClick={async () => {
              if (!confirm(`Delete ${build.name}?`)) return;
              await v.deleteBuild(build.id);
              onClose();
            }}
          >
            Delete
          </button>
          {build.status !== "done" && (
            <button
              className="btn-outline ml-auto"
              onClick={async () => {
                await v.saveBuild({ id: build.id, name: name.trim() || build.name, notes: notes.trim() || null, with_people: withP });
                await v.finishBuild({ ...build, name: name.trim() || build.name, notes: notes.trim() || null, with_people: withP });
                onClose();
              }}
            >
              Finished (save as a memory)
            </button>
          )}
          <button
            className={`btn-primary ${build.status === "done" ? "ml-auto" : ""}`}
            onClick={async () => {
              if (status === "current" && build.status !== "current") await v.makeCurrent(build);
              await v.saveBuild({
                id: build.id,
                name: name.trim() || build.name,
                notes: notes.trim() || null,
                with_people: withP,
                ...(status === "current" ? {} : { status }),
              });
              onClose();
            }}
          >
            Save
          </button>
        </div>
      </div>
    </Sheet>
  );
}

// ---- Board ---------------------------------------------------------------------------------------

const COLUMNS: { id: "backlog" | "playing" | "finished"; label: string }[] = [
  { id: "backlog", label: "Backlog" },
  { id: "playing", label: "Playing" },
  { id: "finished", label: "Finished" },
];

export function GameBoard({ v }: { v: VideoApi }) {
  const [open, setOpen] = useState<Partial<VideoGame> | null>(null);
  const [log, setLog] = useState<VideoGame | true | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const week = weekDates(v.today)[0];
  const minutes = weekMinutes(v.sessions, week);

  const drop = (e: DragEvent, col: (typeof COLUMNS)[number]["id"]) => {
    e.preventDefault();
    setOver(null);
    const g = v.games.find((x) => x.id === e.dataTransfer.getData("text/x-game"));
    if (g && !(col === "finished" && (g.status === "finished" || g.status === "dropped")) && g.status !== col) void v.setStatus(g, col);
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="tnum text-stone-600 dark:text-stone-400">
          This week: <span className="font-semibold text-stone-900 dark:text-white">{hoursLabel(minutes)}</span> played
        </p>
        <div className="flex gap-2">
          <button className="btn-outline" onClick={() => setOpen({ status: "backlog" })}>
            Add a game
          </button>
          <button className="btn-primary" disabled={!v.games.length} onClick={() => setLog(true)}>
            Log time
          </button>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {COLUMNS.map((c) => {
          const list = v.games.filter((g) => (c.id === "finished" ? g.status === "finished" || g.status === "dropped" : g.status === c.id));
          return (
            <div
              key={c.id}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(c.id);
              }}
              onDragLeave={() => setOver((o) => (o === c.id ? null : o))}
              onDrop={(e) => drop(e, c.id)}
              className={`rounded-2xl bg-stone-100 p-3 dark:bg-stone-900 ${over === c.id ? "ring-2 ring-stone-400" : ""}`}
              aria-label={c.label}
            >
              <H2>
                {c.label} <span className="tnum normal-case">· {list.length}</span>
              </H2>
              <ul className="mt-2 space-y-2">
                {list.map((g) => (
                  <li key={g.id}>
                    <div
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/x-game", g.id);
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      className={`card flex items-center gap-2 p-3 ${g.status === "dropped" ? "opacity-60" : ""}`}
                    >
                      <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(g)}>
                        <span className="block truncate font-medium">{g.title}</span>
                        <span className="tnum block text-sm text-stone-500">
                          {[
                            g.platform,
                            `${totalHours(g, v.sessions)} h`,
                            g.rating ? "★".repeat(g.rating) : null,
                            g.status === "dropped" ? "dropped" : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </button>
                      {g.status === "playing" && (
                        <button
                          className="btn-outline shrink-0 px-3 text-sm"
                          onClick={() => setLog(g)}
                          aria-label={`Log time on ${g.title}`}
                        >
                          + Time
                        </button>
                      )}
                    </div>
                  </li>
                ))}
                {list.length === 0 && (
                  <li className="py-2 text-sm text-stone-500">
                    {c.id === "backlog"
                      ? "Games to play someday."
                      : c.id === "playing"
                        ? "Drag a game here, or log time on one."
                        : "Nothing finished yet."}
                  </li>
                )}
              </ul>
            </div>
          );
        })}
      </div>
      {open && (
        <VideoSheet
          v={v}
          game={open}
          onClose={() => setOpen(null)}
          onLog={(g) => {
            setOpen(null);
            setLog(g);
          }}
        />
      )}
      {log && <SessionSheet v={v} preset={log === true ? null : log} onClose={() => setLog(null)} />}
    </section>
  );
}

function VideoSheet({
  v,
  game,
  onClose,
  onLog,
}: {
  v: VideoApi;
  game: Partial<VideoGame>;
  onClose: () => void;
  onLog: (g: VideoGame) => void;
}) {
  const [title, setTitle] = useState(game.title ?? "");
  const [platform, setPlatform] = useState(game.platform ?? "");
  const [hours, setHours] = useState(game.hours ? String(game.hours) : "");
  const [rating, setRating] = useState(game.rating ?? null);
  const [notes, setNotes] = useState(game.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const g = game.id ? v.games.find((x) => x.id === game.id) : undefined;
  const sessions = g ? v.sessions.filter((s) => s.game_id === g.id) : [];

  const save = async () => {
    if (!title.trim()) return setError("Give it a title.");
    const err = await v.saveGame({
      id: game.id,
      title: title.trim().slice(0, 120),
      platform: platform || null,
      hours: Math.max(0, Math.min(100000, Number(hours) || 0)),
      rating,
      notes: notes.trim() || null,
      ...(game.id ? {} : { status: game.status ?? "backlog" }),
    });
    if (err) return setError(err);
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title={game.id ? game.title : "Add a game"}>
      <div className="space-y-3">
        {g && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Move to">
            {(["backlog", "playing", "finished", "dropped"] as const).map((s) => (
              <button
                key={s}
                aria-pressed={g.status === s}
                onClick={() => v.setStatus(g, s)}
                className={`min-h-11 rounded-full border px-4 text-sm capitalize ${g.status === s ? "border-stone-900 bg-stone-900 text-white dark:border-white dark:bg-white dark:text-stone-900" : "border-stone-300 dark:border-stone-700"}`}
              >
                {s}
              </button>
            ))}
          </div>
        )}
        <Field label="Title">
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Platform">
            <select className="input" value={platform} onChange={(e) => setPlatform(e.target.value)}>
              <option value="">–</option>
              {PLATFORMS.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </Field>
          <Field label="Hours before logging here">
            <input
              className="input tnum"
              inputMode="decimal"
              value={hours}
              onChange={(e) => setHours(e.target.value.replace(/[^\d.]/g, ""))}
            />
          </Field>
        </div>
        <div className="flex gap-1" role="group" aria-label="Rating">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              className={`h-11 w-11 text-2xl ${(rating ?? 0) >= n ? "text-amber-600" : "text-stone-300 dark:text-stone-600"}`}
              aria-label={`${n} star${n > 1 ? "s" : ""}`}
              aria-pressed={rating === n}
              onClick={() => setRating(rating === n ? null : n)}
            >
              ★
            </button>
          ))}
        </div>
        <Field label="Notes">
          <textarea className="input min-h-16" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        {g && (
          <div>
            <div className="flex items-center justify-between">
              <H2>Sessions · {totalHours(g, v.sessions)} h total</H2>
              <button className="btn-ghost px-3 text-sm" onClick={() => onLog(g)}>
                + Log time
              </button>
            </div>
            <ul className="mt-1 max-h-48 divide-y divide-stone-100 overflow-y-auto text-sm dark:divide-stone-800">
              {sessions.map((s) => (
                <li key={s.id} className="flex min-h-11 items-center gap-2">
                  <span className="flex-1">
                    {prettyDate(s.played_on, v.today)} · <span className="tnum">{s.minutes} min</span>
                    {s.with_people.length ? ` · with ${s.with_people.join(", ")}` : ""}
                    {s.memory_id ? " · in Memories" : ""}
                  </span>
                  <button className="h-11 w-11 text-stone-400" aria-label="Delete session" onClick={() => v.deleteSession(s.id)}>
                    ×
                  </button>
                </li>
              ))}
              {sessions.length === 0 && <li className="py-2 text-stone-500">No sessions logged.</li>}
            </ul>
          </div>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-2">
          {game.id && (
            <button
              className="btn-ghost text-red-700"
              onClick={async () => {
                if (!confirm(`Delete ${game.title} and its sessions?`)) return;
                await v.deleteGame(game.id!);
                onClose();
              }}
            >
              Delete
            </button>
          )}
          <button className="btn-primary ml-auto" onClick={save}>
            Save
          </button>
        </div>
      </div>
    </Sheet>
  );
}

function SessionSheet({ v, preset, onClose }: { v: VideoApi; preset: VideoGame | null; onClose: () => void }) {
  const order = [...v.games].sort((a, b) => Number(b.status === "playing") - Number(a.status === "playing"));
  const [gameId, setGameId] = useState(preset?.id ?? order[0]?.id ?? "");
  const [minutes, setMinutes] = useState("60");
  const [day, setDay] = useState(v.today);
  const [withP, setWithP] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [memory, setMemory] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const game = v.games.find((g) => g.id === gameId);
  const m = Math.round(Number(minutes) || 0);

  return (
    <Sheet open onClose={onClose} title="Log time played">
      <div className="space-y-3">
        <Field label="Game">
          <select className="input" value={gameId} onChange={(e) => setGameId(e.target.value)}>
            {order.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
        </Field>
        <Group label="How long (minutes)">
          <div className="flex flex-wrap gap-2">
            {[30, 60, 90, 120, 180].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={m === n}
                onClick={() => setMinutes(String(n))}
                className={`min-h-11 min-w-14 rounded-full border px-3 text-sm ${m === n ? "border-stone-900 bg-stone-900 text-white dark:border-white dark:bg-white dark:text-stone-900" : "border-stone-300 dark:border-stone-700"}`}
              >
                {n < 60 ? `${n}m` : `${n / 60}h`}
              </button>
            ))}
            <input
              className="input tnum w-24"
              inputMode="numeric"
              value={minutes}
              onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ""))}
              aria-label="Minutes"
            />
          </div>
        </Group>
        <Field label="Day">
          <input type="date" className="input" value={day} max={v.today} onChange={(e) => setDay(e.target.value || v.today)} />
        </Field>
        <Group label="Played with">
          <WithPicker people={v.people} value={withP} onChange={setWithP} />
        </Group>
        <Field label="Note">
          <input
            className="input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Beat the Ender Dragon"
            maxLength={300}
          />
        </Field>
        {withP.length > 0 && (
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" className="h-5 w-5" checked={memory} onChange={(e) => setMemory(e.target.checked)} />
            Save it to Memories too
          </label>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button
          className="btn-primary w-full"
          disabled={!game || m < 1 || m > 1440 || busy}
          onClick={async () => {
            setBusy(true);
            const err = await v.logSession({
              game: game!,
              played_on: day,
              minutes: m,
              with_people: withP,
              note,
              memory: memory && withP.length > 0,
            });
            setBusy(false);
            if (err) return setError(err);
            onClose();
          }}
        >
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
    </Sheet>
  );
}
