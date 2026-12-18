"use client";
import { useEffect, useMemo, useState } from "react";
import { useData } from "@/components/DataProvider";
import { gameResult, KIND_META, MEMORY_KINDS, passport, scoreLine, yearInReview, yearsOf, type Memory, type MemoryKind } from "@/lib/memories";
import { prettyDate } from "@/lib/time";
import { MemoryForm } from "./MemoryForm";
import { useMemories } from "./useMemories";

type Tab = "timeline" | "passport" | "year";

const monthLabel = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
};
const fullDate = (d: string) => prettyDate(d, "") + `, ${d.slice(0, 4)}`;

export function MemoriesView() {
  const { today } = useData();
  const mem = useMemories();
  const [tab, setTab] = useState<Tab>("timeline");
  const [editing, setEditing] = useState<Memory | "new" | null>(null);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Memories</h1>
        <button className="btn-primary" onClick={() => setEditing("new")}>
          + Add memory
        </button>
      </header>
      <div className="flex rounded-xl bg-stone-100 p-1 dark:bg-stone-800" role="tablist">
        {(
          [
            ["timeline", "Timeline"],
            ["passport", "Passport"],
            ["year", "Year in review"],
          ] as [Tab, string][]
        ).map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`min-h-10 flex-1 rounded-lg px-2 text-sm ${tab === k ? "bg-white font-semibold shadow-sm dark:bg-stone-950" : "text-stone-500"}`}
          >
            {k === "passport" ? (
              <>
                <span className="hidden sm:inline">Ballpark </span>
                {label}
              </>
            ) : (
              label
            )}
          </button>
        ))}
      </div>

      {mem.loaded && mem.memories.length === 0 ? (
        <div className="card p-6 text-center text-stone-500">
          <p className="text-lg">Nothing here yet.</p>
          <p className="mt-1">Add a game, concert, round or trip, or just tell the brain dump on Today: &ldquo;went to the Bucks game with Austin, they won.&rdquo;</p>
        </div>
      ) : tab === "timeline" ? (
        <Timeline memories={mem.memories} urls={mem.urls} want={mem.want} onOpen={setEditing} />
      ) : tab === "passport" ? (
        <Passport memories={mem.memories} />
      ) : (
        <Year memories={mem.memories} thisYear={+today.slice(0, 4)} />
      )}

      <MemoryForm
        open={editing !== null}
        memory={editing === "new" ? null : editing}
        today={today}
        urls={mem.urls}
        want={mem.want}
        onSave={mem.save}
        onDelete={mem.remove}
        onClose={() => setEditing(null)}
      />
    </div>
  );
}

export function MemoryCard({ m, urls, onOpen }: { m: Memory; urls: Record<string, string>; onOpen?: (m: Memory) => void }) {
  const meta = KIND_META[m.kind];
  const r = m.kind === "game" ? gameResult(m.details) : null;
  const line = m.kind === "game" ? scoreLine(m.details) : m.kind === "golf_round" && m.details.score ? `Shot ${m.details.score}` : "";
  return (
    <button className="card block w-full p-3 text-left transition hover:border-stone-300 dark:hover:border-stone-700" onClick={() => onOpen?.(m)}>
      <div className="flex items-start gap-3">
        <span className="text-2xl" aria-hidden>
          {meta.emoji}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-semibold">{m.title}</span>
            {r && (
              <span
                className={`shrink-0 rounded-md px-2 text-sm font-bold ${r === "W" ? "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300" : r === "L" ? "bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300" : "bg-stone-100"}`}
              >
                {r === "W" ? "W" : r === "L" ? "L" : "T"}
              </span>
            )}
          </div>
          <div className="text-sm text-stone-500">
            {[fullDate(m.happened_on), m.place].filter(Boolean).join(" · ")}
            {m.rating ? ` · ${"★".repeat(m.rating)}` : ""}
          </div>
          {line && <div className="text-sm text-stone-600 dark:text-stone-400">{line}</div>}
          {m.people.length > 0 && <div className="text-sm text-stone-600 dark:text-stone-400">with {m.people.join(", ")}</div>}
          {m.notes && <p className="mt-1 line-clamp-2 text-sm">{m.notes}</p>}
          {m.photo_paths.length > 0 && (
            <div className="mt-2 flex gap-1.5 overflow-hidden">
              {m.photo_paths.slice(0, 4).map((p) => (
                <div key={p} className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-stone-100 dark:bg-stone-800">
                  {/* eslint-disable-next-line @next/next/no-img-element -- private signed URL */}
                  {urls[p] && <img src={urls[p]} alt="" className="h-full w-full object-cover" loading="lazy" />}
                </div>
              ))}
              {m.photo_paths.length > 4 && <span className="self-center text-sm text-stone-500">+{m.photo_paths.length - 4}</span>}
            </div>
          )}
        </div>
      </div>
    </button>
  );
}

function Timeline({ memories, urls, want, onOpen }: { memories: Memory[]; urls: Record<string, string>; want: (p: string[]) => void; onOpen: (m: Memory) => void }) {
  const [kind, setKind] = useState<MemoryKind | "all">("all");
  const [limit, setLimit] = useState(60);
  const shown = useMemo(() => memories.filter((m) => kind === "all" || m.kind === kind), [memories, kind]);
  const page = shown.slice(0, limit);
  useEffect(() => {
    want(page.flatMap((m) => m.photo_paths.slice(0, 4)));
  }, [page, want]);
  const groups: [string, Memory[]][] = [];
  for (const m of page) {
    const ym = m.happened_on.slice(0, 7);
    const g = groups.at(-1);
    if (g && g[0] === ym) g[1].push(m);
    else groups.push([ym, [m]]);
  }
  const present = MEMORY_KINDS.filter((k) => memories.some((m) => m.kind === k));
  return (
    <div className="space-y-4">
      {present.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {(["all", ...present] as const).map((k) => (
            <button
              key={k}
              onClick={() => setKind(k)}
              aria-pressed={kind === k}
              className={`min-h-11 rounded-full px-3 text-sm ${kind === k ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "bg-stone-100 dark:bg-stone-800"}`}
            >
              {k === "all" ? "All" : `${KIND_META[k].emoji} ${KIND_META[k].label}`}
            </button>
          ))}
        </div>
      )}
      {groups.map(([ym, list]) => (
        <section key={ym}>
          <h2 className="mb-2 px-1 text-sm font-semibold uppercase tracking-wide text-stone-500">{monthLabel(ym)}</h2>
          <div className="space-y-2">
            {list.map((m) => (
              <MemoryCard key={m.id} m={m} urls={urls} onOpen={onOpen} />
            ))}
          </div>
        </section>
      ))}
      {shown.length > limit && (
        <button className="btn-outline w-full" onClick={() => setLimit(limit + 60)}>
          Show older
        </button>
      )}
    </div>
  );
}

const record = (w: number, l: number, t: number) => `${w}–${l}${t ? `–${t}` : ""}`;

function Passport({ memories }: { memories: Memory[] }) {
  const { stops, total } = useMemo(() => passport(memories), [memories]);
  if (!stops.length) {
    return <div className="card p-6 text-center text-stone-500">Add a game with its stadium or arena and it gets stamped here.</div>;
  }
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Venues" value={String(stops.length)} />
        <Stat label="Games" value={String(total.games)} />
        <Stat label="My record" value={total.w + total.l + total.t ? record(total.w, total.l, total.t) : "–"} />
      </div>
      <ul className="card divide-y divide-stone-100 dark:divide-stone-800" aria-label="Venues">
        {stops.map((s) => (
          <li key={s.venue} className="flex items-center gap-3 px-4 py-3">
            <span className="text-2xl" aria-hidden>
              🏟️
            </span>
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{s.venue}</div>
              <div className="text-sm text-stone-500">
                {s.sports.join(", ") || "Games"} · first {fullDate(s.first)}
              </div>
            </div>
            <div className="tnum text-right">
              <div className="font-semibold">
                {s.visits} visit{s.visits === 1 ? "" : "s"}
              </div>
              {s.w + s.l + s.t > 0 && <div className="text-sm text-stone-500">{record(s.w, s.l, s.t)}</div>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Year({ memories, thisYear }: { memories: Memory[]; thisYear: number }) {
  const years = yearsOf(memories, thisYear);
  const [year, setYear] = useState(thisYear);
  const y = useMemo(() => yearInReview(memories, year), [memories, year]);
  const maxKind = Math.max(1, ...y.byKind.map((k) => k.n));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {years.map((yr) => (
          <button
            key={yr}
            onClick={() => setYear(yr)}
            aria-pressed={year === yr}
            className={`tnum min-h-11 rounded-full px-3 text-sm ${year === yr ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "bg-stone-100 dark:bg-stone-800"}`}
          >
            {yr}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Memories" value={String(y.total)} />
        <Stat label="Games" value={y.games.games ? `${y.games.games}` : "–"} sub={y.games.w + y.games.l ? `${record(y.games.w, y.games.l, y.games.t)} record` : undefined} />
        <Stat label="Golf rounds" value={y.rounds ? String(y.rounds) : "–"} sub={y.bestGolf ? `best ${y.bestGolf}` : undefined} />
        <Stat label="Places" value={String(y.places.length)} />
      </div>
      {y.total === 0 ? (
        <p className="card p-4 text-stone-500">No memories in {year} yet.</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-3">
          <section className="card p-4" aria-label="By kind">
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">By kind</h2>
            <ul className="space-y-2">
              {y.byKind.map((k) => (
                <li key={k.kind} className="text-sm">
                  <div className="flex justify-between">
                    <span>
                      {KIND_META[k.kind].emoji} {KIND_META[k.kind].label}
                    </span>
                    <span className="tnum font-semibold">{k.n}</span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-stone-100 dark:bg-stone-800">
                    <div className="h-2 rounded-full bg-stone-600 dark:bg-stone-300" style={{ width: `${(k.n / maxKind) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
          <TopList title="Places" items={y.places} empty="No places added" />
          <TopList title="Most time with" items={y.people} empty="No people added" />
        </div>
      )}
    </div>
  );
}

function TopList({ title, items, empty }: { title: string; items: { name: string; n: number }[]; empty: string }) {
  return (
    <section className="card p-4" aria-label={title}>
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">{title}</h2>
      {items.length === 0 ? (
        <p className="text-sm text-stone-500">{empty}</p>
      ) : (
        <ol className="space-y-1.5 text-sm">
          {items.map((i) => (
            <li key={i.name} className="flex justify-between gap-2">
              <span className="truncate">{i.name}</span>
              <span className="tnum text-stone-500">{i.n}×</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card p-3">
      <div className="text-xs font-semibold uppercase tracking-wide text-stone-500">{label}</div>
      <div className="tnum mt-1 text-3xl font-bold leading-none">{value}</div>
      {sub && <div className="mt-1 text-sm text-stone-500">{sub}</div>}
    </div>
  );
}
