"use client";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { Sheet } from "@/components/Sheet";
import {
  BUILTINS,
  builtinFor,
  CATEGORIES,
  combinedShare,
  detectGame,
  gameStats,
  parseCustom,
  STARTERS,
  streak,
  fmtClock,
  type Category,
  type DailyGame,
  type DailyResult,
  type Parsed,
} from "@/lib/play";
import { addDays, prettyDate } from "@/lib/time";
import type { DailyApi } from "./usePlay";

export const H2 = ({ children }: { children: ReactNode }) => (
  <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{children}</h2>
);

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-stone-500">{label}</span>
      {children}
    </label>
  );
}

const CAT_LABEL: Record<Category, string> = { word: "Word", sports: "Sports", trivia: "Trivia", geo: "Geography", other: "Other" };

// ---- Today's games (Today tile and the Play page) -------------------------------------------------

export function TodayGames({ d, compact }: { d: DailyApi; compact?: boolean }) {
  const [paste, setPaste] = useState<DailyGame | true | null>(null);
  const [copied, setCopied] = useState(false);
  const done = d.active.filter((g) => d.results.some((r) => r.game_id === g.id && r.played_on === d.today));
  const share = combinedShare(d.active, d.results, d.today);

  return (
    <section className="card p-4" aria-label="Today's games">
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <H2>
          Daily games{" "}
          <span className="tnum normal-case">
            · {done.length} of {d.active.length}
          </span>
        </H2>
        {compact ? (
          <Link href="/play" className="-my-3 inline-block px-1 py-3 text-sm text-stone-500 underline-offset-2 hover:underline">
            Open
          </Link>
        ) : null}
      </div>
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {d.active.map((g) => {
          const r = d.results.find((x) => x.game_id === g.id && x.played_on === d.today);
          const s = streak(
            d.results.filter((x) => x.game_id === g.id),
            d.today,
          );
          return (
            <li key={g.id} className="flex min-h-12 items-center gap-2">
              <a
                href={g.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-11 min-w-0 flex-1 items-center gap-2"
                aria-label={`Open ${g.name} (new tab)`}
              >
                <span
                  aria-hidden
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs ${
                    r
                      ? r.solved === false
                        ? "bg-stone-300 text-stone-700 dark:bg-stone-700 dark:text-stone-200"
                        : "bg-green-600 text-white"
                      : "border-2 border-stone-300 dark:border-stone-600"
                  }`}
                >
                  {r ? (r.solved === false ? "×" : "✓") : ""}
                </span>
                <span className="truncate font-medium">{g.name}</span>
                <span className="text-stone-400" aria-hidden>
                  ↗
                </span>
              </a>
              {r ? (
                <span className="tnum shrink-0 text-sm text-stone-600 dark:text-stone-300">
                  {r.details.summary ?? (r.solved === false ? "Missed" : "Done")}
                </span>
              ) : (
                <button
                  className="min-h-11 shrink-0 rounded-lg px-3 text-sm text-stone-500 underline-offset-2 hover:bg-stone-100 hover:underline dark:hover:bg-stone-800"
                  onClick={() => setPaste(g)}
                  aria-label={`Paste ${g.name} result`}
                >
                  Paste
                </button>
              )}
              <span
                className={`tnum w-12 shrink-0 text-right text-sm ${s ? "text-orange-700 dark:text-orange-400" : "text-stone-400"}`}
                aria-label={`${s}-day streak`}
              >
                {s ? `🔥${s}` : "–"}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn-primary flex-1" onClick={() => setPaste(true)}>
          Paste a result
        </button>
        {!compact && share && (
          <button
            className="btn-outline flex-1"
            onClick={async () => {
              await navigator.clipboard?.writeText(share).catch(() => {});
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
          >
            {copied ? "Copied" : "Copy my results"}
          </button>
        )}
      </div>
      {paste && <PasteSheet d={d} preset={paste === true ? null : paste} onClose={() => setPaste(null)} />}
    </section>
  );
}

// ---- Paste a result ------------------------------------------------------------------------------

type Read = (Parsed & { lower_better?: boolean; parser?: string | null }) | null;

export function PasteSheet({ d, preset, onClose }: { d: DailyApi; preset: DailyGame | null; onClose: () => void }) {
  const [text, setText] = useState("");
  const [day, setDay] = useState(d.today);
  const [pick, setPick] = useState(preset?.id ?? "");
  const [claude, setClaude] = useState<{ busy: boolean; error: string | null; read: Read; for: string }>({
    busy: false,
    error: null,
    read: null,
    for: "",
  });
  const [saveParser, setSaveParser] = useState(true);
  const [busy, setBusy] = useState(false);

  // Built-in or saved parsers first: they know which game it is.
  const auto = useMemo(() => (text.trim() ? detectGame(d.games, text) : null), [d.games, text]);
  const game = auto?.game ?? d.games.find((g) => g.id === pick) ?? null;
  const read: Read = auto?.parsed ?? (claude.for === `${pick}|${text}` ? claude.read : null);
  const existing = game ? d.results.find((r) => r.game_id === game.id && r.played_on === day) : null;
  const canLearn = !!(read && !auto && claude.read?.parser && game && !BUILTINS[game.share_pattern ?? ""]);

  const askClaude = async () => {
    if (!game) return;
    setClaude({ busy: true, error: null, read: null, for: "" });
    const res = await fetch("/api/play/parse", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ game: game.name, text }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => null) : null;
    if (!res?.ok || !data) return setClaude({ busy: false, error: data?.error ?? "Couldn't reach the server.", read: null, for: "" });
    setClaude({ busy: false, error: null, read: data, for: `${pick}|${text}` });
  };

  const save = async () => {
    if (!game || !read) return;
    setBusy(true);
    if (canLearn && saveParser)
      await d.saveGame({ id: game.id, share_pattern: claude.read!.parser!, lower_better: claude.read!.lower_better ?? true });
    // A game with no reader yet still learns which way its scores go.
    else if (
      !auto &&
      claude.read &&
      !game.share_pattern &&
      claude.read.lower_better !== undefined &&
      claude.read.lower_better !== game.lower_better
    )
      await d.saveGame({ id: game.id, lower_better: claude.read.lower_better });
    const err = await d.saveResult(game.id, { score: read.score, solved: read.solved, details: read.details }, text.trim(), day);
    setBusy(false);
    if (!err) onClose();
  };

  return (
    <Sheet open onClose={onClose} title={preset ? `${preset.name} result` : "Paste a result"}>
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm text-stone-500">Tap Share in the game, then paste it here.</p>
          {typeof navigator !== "undefined" && navigator.clipboard?.readText && (
            <button
              className="btn-outline shrink-0"
              onClick={async () => {
                const t = await navigator.clipboard.readText().catch(() => "");
                if (t) setText(t);
              }}
            >
              Paste
            </button>
          )}
        </div>
        <textarea
          className="input min-h-32 font-mono text-sm"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"Wordle 1,640 3/6\n⬛🟨⬛⬛⬛\n…"}
          aria-label="Share text"
          maxLength={2000}
        />

        {text.trim() && !auto && (
          <div className="space-y-2 rounded-xl bg-stone-100 p-3 dark:bg-stone-800">
            <p className="text-sm">None of your games&apos; readers recognise this. Which game is it?</p>
            <div className="flex gap-2">
              <select className="input flex-1" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Which game">
                <option value="">Choose…</option>
                {d.games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              <button className="btn-outline shrink-0" disabled={!pick || claude.busy} onClick={askClaude}>
                {claude.busy ? "Reading…" : "Read it with Claude"}
              </button>
            </div>
            {claude.error && <p className="text-sm text-red-700">{claude.error}</p>}
          </div>
        )}

        {game && read && (
          <div className="rounded-xl border border-stone-200 p-3 dark:border-stone-700" role="status">
            <p className="font-medium">
              {game.name}: {read.details.summary} {read.solved ? "✓" : "· not solved"}
            </p>
            {existing && (
              <p className="text-sm text-stone-500">
                Replaces the {prettyDate(day, d.today).toLowerCase()} result ({existing.details.summary}).
              </p>
            )}
            {canLearn && (
              <label className="mt-2 flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" className="h-5 w-5" checked={saveParser} onChange={(e) => setSaveParser(e.target.checked)} />
                Read {game.name} this way from now on (no Claude needed next time)
              </label>
            )}
          </div>
        )}

        <div className="flex items-end gap-2">
          <Field label="Played on">
            <input
              type="date"
              className="input"
              value={day}
              max={d.today}
              min={addDays(d.today, -30)}
              onChange={(e) => setDay(e.target.value || d.today)}
            />
          </Field>
          <button className="btn-primary flex-1" disabled={!game || !read || busy} onClick={save}>
            {busy ? "Saving…" : "Save result"}
          </button>
        </div>
      </div>
    </Sheet>
  );
}

// ---- Add / edit a game ---------------------------------------------------------------------------

export function GameSheet({ d, game, onClose }: { d: DailyApi; game: Partial<DailyGame>; onClose: () => void }) {
  const [name, setName] = useState(game.name ?? "");
  const [url, setUrl] = useState(game.url ?? "https://");
  const [category, setCategory] = useState<Category>(game.category ?? "other");
  const [mine, setMine] = useState(game.mine ?? false);
  const [active, setActive] = useState(game.active ?? true);
  const [example, setExample] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const builtin = game.share_pattern && BUILTINS[game.share_pattern] ? BUILTINS[game.share_pattern].name : null;
  const learned = !!parseCustom(game.share_pattern ?? null);

  const save = async () => {
    const n = name.trim();
    let u: URL | null = null;
    try {
      u = new URL(url.trim());
    } catch {}
    if (!n) return setStatus("Give it a name.");
    if (!u || !/^https?:$/.test(u.protocol)) return setStatus("Use the game's web address (https://…).");
    setBusy(true);
    setStatus(null);
    const row: Partial<DailyGame> = { id: game.id, name: n.slice(0, 60), url: u.toString(), category, mine, active };
    // An example result teaches the game's reader: a built-in one if it matches, else Claude writes one.
    if (example.trim()) {
      const key = builtinFor(example);
      if (key) {
        row.share_pattern = key;
        row.lower_better = BUILTINS[key].lower_better;
      } else {
        const res = await fetch("/api/play/parse", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ game: n, text: example }),
        }).catch(() => null);
        const data = res ? await res.json().catch(() => null) : null;
        if (!res?.ok || !data) {
          setBusy(false);
          return setStatus(data?.error ?? "Couldn't read the example.");
        }
        row.lower_better = data.lower_better;
        if (data.parser) row.share_pattern = data.parser;
        else setStatus("Saved. Claude will read this game's results each time you paste one.");
      }
    }
    const err = await d.saveGame(row);
    setBusy(false);
    if (err) return setStatus(err);
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title={game.id ? `Edit ${game.name}` : "Add a daily game"}>
      <div className="space-y-3">
        <Field label="Name">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        </Field>
        <Field label="Web address">
          <input className="input" type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Kind">
            <select className="input" value={category} onChange={(e) => setCategory(e.target.value as Category)}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CAT_LABEL[c]}
                </option>
              ))}
            </select>
          </Field>
          <label className="flex min-h-11 items-end gap-2 pb-2">
            <input type="checkbox" className="h-5 w-5" checked={mine} onChange={(e) => setMine(e.target.checked)} />I made this game
          </label>
        </div>
        <Field
          label={
            builtin
              ? `Reads results as ${builtin}. Paste an example to change it.`
              : learned
                ? "Has a saved reader. Paste an example to relearn it."
                : "One example result (from its Share button)"
          }
        >
          <textarea
            className="input min-h-24 font-mono text-sm"
            value={example}
            onChange={(e) => setExample(e.target.value)}
            placeholder="Paste a share text"
            maxLength={2000}
          />
        </Field>
        {game.id && (
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" className="h-5 w-5" checked={active} onChange={(e) => setActive(e.target.checked)} />
            Show on today&apos;s list
          </label>
        )}
        {status && <p className="text-sm text-stone-600 dark:text-stone-300">{status}</p>}
        <div className="flex gap-2">
          {game.id && (
            <button
              className="btn-ghost text-red-700"
              onClick={async () => {
                if (!confirm(`Delete ${game.name} and all its results?`)) return;
                await d.deleteGame(game.id!);
                onClose();
              }}
            >
              Delete
            </button>
          )}
          <button className="btn-primary ml-auto" disabled={busy} onClick={save}>
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </Sheet>
  );
}

// ---- Stats ---------------------------------------------------------------------------------------

function avgLabel(g: DailyGame, avg: number | null) {
  if (avg === null) return "–";
  return g.share_pattern === "mini" ? fmtClock(avg) : String(avg);
}

/** One card per game: streaks, solved, average, best week, and the last 14 days. */
export function GameStatsList({ d, onEdit }: { d: DailyApi; onEdit: (g: DailyGame) => void }) {
  const days = Array.from({ length: 14 }, (_, i) => addDays(d.today, i - 13));
  const groups: [string, DailyGame[]][] = [
    ["Your games", d.games.filter((g) => !g.mine)],
    ["Games you made", d.games.filter((g) => g.mine)],
  ];
  return (
    <div className="space-y-4">
      {groups.map(([label, list]) =>
        list.length === 0 ? null : (
          <section key={label} className="space-y-2">
            <H2>{label}</H2>
            <ul className="grid gap-2 md:grid-cols-2">
              {list.map((g) => {
                const rs = d.results.filter((r) => r.game_id === g.id);
                const s = gameStats(g, rs, d.today);
                return (
                  <li key={g.id} className={`card p-3 ${g.active ? "" : "opacity-60"}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{g.name}</p>
                        <p className="text-xs text-stone-500">
                          {CAT_LABEL[g.category]}
                          {g.active ? "" : " · hidden"} · {g.lower_better ? "lower is better" : "higher is better"}
                        </p>
                      </div>
                      <button className="btn-ghost -mr-2 -mt-1 px-3 text-sm" onClick={() => onEdit(g)}>
                        Edit
                      </button>
                    </div>
                    <dl className="mt-2 grid grid-cols-4 gap-1 text-center">
                      {[
                        ["Streak", s.streak ? `🔥${s.streak}` : "0"],
                        ["Best", String(s.best_streak)],
                        ["Solved", s.played ? `${s.solved}/${s.played}` : "–"],
                        ["Average", avgLabel(g, s.average)],
                      ].map(([k, v]) => (
                        <div key={k}>
                          <dt className="text-xs text-stone-500">{k}</dt>
                          <dd className="tnum font-semibold">{v}</dd>
                        </div>
                      ))}
                    </dl>
                    <Last14 days={days} results={rs} today={d.today} />
                    <p className="mt-1 text-xs text-stone-500">
                      {s.best_week
                        ? `Best week: ${prettyDate(s.best_week.week, d.today)} (${s.best_week.average !== null ? `avg ${avgLabel(g, s.best_week.average)}, ` : ""}${s.best_week.solved} solved)`
                        : "Best week shows after 3 plays in a week."}
                    </p>
                  </li>
                );
              })}
            </ul>
          </section>
        ),
      )}
    </div>
  );
}

/** The last 14 days: solved (filled), missed (×) or not played (empty). Text labels carry it too. */
function Last14({ days, results, today }: { days: string[]; results: DailyResult[]; today: string }) {
  const by = new Map(results.map((r) => [r.played_on, r]));
  const solved = days.filter((x) => by.get(x) && by.get(x)!.solved !== false).length;
  const missed = days.filter((x) => by.get(x)?.solved === false).length;
  return (
    <div className="mt-2" role="img" aria-label={`Last 14 days: ${solved} solved, ${missed} missed, ${14 - solved - missed} not played`}>
      <div className="flex gap-[2px]">
        {days.map((x) => {
          const r = by.get(x);
          return (
            <span
              key={x}
              title={`${prettyDate(x, today)}: ${r ? (r.details.summary ?? (r.solved === false ? "missed" : "done")) : "not played"}`}
              className={`flex h-5 flex-1 items-center justify-center rounded text-[10px] ${
                r
                  ? r.solved === false
                    ? "bg-stone-300 text-stone-700 dark:bg-stone-600 dark:text-stone-100"
                    : "bg-green-600"
                  : "border border-stone-200 dark:border-stone-700"
              }`}
            >
              {r?.solved === false ? "×" : ""}
            </span>
          );
        })}
      </div>
    </div>
  );
}

// ---- Setup ---------------------------------------------------------------------------------------

export function DailySetup({ d }: { d: DailyApi }) {
  const [on, setOn] = useState<Set<string>>(new Set(STARTERS.filter((s) => !s.extra).map((s) => s.key)));
  const [busy, setBusy] = useState(false);
  const toggle = (k: string) =>
    setOn((o) => {
      const n = new Set(o);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  return (
    <section className="card space-y-3 p-4">
      <div>
        <h2 className="text-lg font-semibold">Pick your daily games</h2>
        <p className="text-sm text-stone-500">
          Each one opens its site from your list. Paste the share text after you play, and it tracks your streak and stats. You can add any
          other daily game later.
        </p>
      </div>
      {(["Starter set", "Sports, geography and trivia"] as const).map((label, i) => (
        <div key={label}>
          <H2>{label}</H2>
          <ul className="mt-1 grid gap-1 sm:grid-cols-2">
            {STARTERS.filter((s) => !!s.extra === (i === 1)).map((s) => (
              <li key={s.key}>
                <label className="flex min-h-11 items-center gap-3">
                  <input type="checkbox" className="h-5 w-5" checked={on.has(s.key)} onChange={() => toggle(s.key)} />
                  <span>
                    {s.name} <span className="text-sm text-stone-500">{CAT_LABEL[s.category]}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <button
        className="btn-primary w-full"
        disabled={busy || on.size === 0}
        onClick={async () => {
          setBusy(true);
          await d.setUp([...on]);
          setBusy(false);
        }}
      >
        {busy ? "Setting up…" : `Add ${on.size} game${on.size === 1 ? "" : "s"}`}
      </button>
    </section>
  );
}
