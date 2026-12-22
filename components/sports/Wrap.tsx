"use client";
// Fantasy season wrap-up for one league: record, highlights, weekly scores, head-to-head, and from Sleeper:
// top scorers, pickups that paid off, trades and bench points. Owner-only; never sent to Claude.
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { lastSeason, weekWrap, type Game, type SleeperWrap } from "@/lib/fantasy-wrap";
import { PLATFORMS, record } from "@/lib/sports";
import { Err, H2, plusMinus, tone, usd, whenLabel } from "./parts";
import { useSports } from "./useSports";

const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
const f1 = (n: number) => n.toFixed(1);
type Saved = { data: SleeperWrap; through_week: number | null; made_at: string };

export function WrapView() {
  const api = useSports();
  const id = useSearchParams().get("league");
  const l = api.leagues.find((x) => x.id === id);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [table, setTable] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const loadSaved = useCallback(async () => {
    if (!id) return;
    const { data, error } = await api.supabase.from("fantasy_wrapups").select("data, through_week, made_at").eq("league_id", id).maybeSingle();
    if (error) return setTable(false);
    setSaved((data as Saved | null) ?? null);
  }, [api.supabase, id]);
  useEffect(() => {
    const t = setTimeout(loadSaved, 0);
    return () => clearTimeout(t);
  }, [loadSaved]);

  if (!api.loaded) return <p className="mx-auto max-w-3xl text-stone-500">Loading…</p>;
  if (!l)
    return (
      <div className="mx-auto max-w-3xl space-y-3">
        <Link href="/sports" className="text-sm text-stone-500">
          ← Sports
        </Link>
        <p className="card p-4 text-stone-500">That league isn&apos;t here.</p>
      </div>
    );

  const w = weekWrap(api.weeks.filter((x) => x.league_id === l.id));
  const prev = lastSeason(l, api.leagues);
  const done = l.status === "complete";
  const net = l.entry_fee != null || l.winnings != null ? Math.round(((l.winnings ?? 0) - (l.entry_fee ?? 0)) * 100) / 100 : null;
  const pf = l.points_for ?? (w ? w.games.reduce((s, g) => s + g.me, 0) : null);

  const fetchSleeper = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/sports/wrap", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ league_id: l.id }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? "Couldn't reach Sleeper.");
      await loadSaved();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't reach Sleeper.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/sports" className="text-sm text-stone-500">
        ← Sports
      </Link>
      <header>
        <p className="text-sm text-stone-500">
          {l.season} season wrap-up{!done && w ? ` · so far, through week ${w.games[w.games.length - 1].week}` : ""}
        </p>
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{l.name}</h1>
        <p className="text-sm text-stone-500">
          {PLATFORMS.find((p) => p.id === l.platform)?.label}
          {l.team_name ? ` · ${l.team_name}` : ""}
        </p>
      </header>

      <section className="card space-y-2 p-4" aria-label="How it went">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="tnum text-4xl font-bold">{record(l)}</p>
            {l.rank && (
              <p className="text-stone-600 dark:text-stone-400">
                {done ? "Finished" : "Sitting"} {ord(l.rank)}
                {l.teams ? ` of ${l.teams}` : ""}
                {done && l.rank === 1 ? " 🏆" : ""}
              </p>
            )}
          </div>
          {net != null && (
            <p className="text-right text-sm">
              <span className="text-stone-500">
                {l.entry_fee != null ? `Buy-in ${usd(l.entry_fee)}` : ""}
                {l.winnings ? ` · won ${usd(l.winnings)}` : ""}
              </span>
              <span className={`block text-lg font-semibold tnum ${tone(net)}`}>{plusMinus(net)}</span>
            </p>
          )}
        </div>
        <p className="text-sm text-stone-600 dark:text-stone-400">
          {pf != null && `${f1(pf)} points for`}
          {l.points_against != null && `, ${f1(l.points_against)} against`}
          {w && ` · ${f1(w.avg)} a week`}
        </p>
        {prev && (
          <p className="text-sm">
            <span className="text-stone-500">Last season:</span> {record(prev)}
            {prev.rank ? `, ${ord(prev.rank)}` : ""}
            {prev.wins !== l.wins && <span className={tone(l.wins - prev.wins)}> · {l.wins > prev.wins ? `${l.wins - prev.wins} more` : `${prev.wins - l.wins} fewer`} win{Math.abs(l.wins - prev.wins) === 1 ? "" : "s"}</span>}
          </p>
        )}
      </section>

      {w ? (
        <>
          <WeekBars games={w.games} />
          <section className="card p-4" aria-label="Highlights">
            <H2>Highlights</H2>
            <ul className="mt-2 divide-y divide-stone-100 text-sm dark:divide-stone-800">
              <Hi label="Best week" g={w.best} />
              <Hi label="Worst week" g={w.worst} />
              {w.bigWin && <Hi label="Biggest win" g={w.bigWin} margin />}
              {w.closeWin && w.closeWin !== w.bigWin && <Hi label="Closest win" g={w.closeWin} margin />}
              {w.closeLoss && <Hi label="Toughest loss" g={w.closeLoss} margin />}
              {w.unlucky && w.unlucky !== w.closeLoss && <Hi label="Unlucky loss (above your average)" g={w.unlucky} />}
              {w.winStreak && w.winStreak.len > 1 && (
                <li className="flex justify-between gap-2 py-2">
                  <span>Longest win streak</span>
                  <span className="text-right">
                    {w.winStreak.len} straight <span className="text-stone-500">(weeks {w.winStreak.from}–{w.winStreak.to})</span>
                  </span>
                </li>
              )}
              {w.loseStreak && w.loseStreak.len > 1 && (
                <li className="flex justify-between gap-2 py-2">
                  <span>Longest skid</span>
                  <span className="text-right">
                    {w.loseStreak.len} straight <span className="text-stone-500">(weeks {w.loseStreak.from}–{w.loseStreak.to})</span>
                  </span>
                </li>
              )}
            </ul>
          </section>
          {w.h2h.length > 0 && (
            <section className="card p-4" aria-label="Head to head">
              <H2>Head to head</H2>
              <ul className="mt-2 divide-y divide-stone-100 text-sm dark:divide-stone-800">
                {w.h2h.map((h) => (
                  <li key={h.name} className="flex justify-between gap-2 py-1.5">
                    <span className="min-w-0 truncate">{h.name}</span>
                    <span className={`tnum shrink-0 ${tone(h.w - h.l)}`}>
                      {h.w}-{h.l}
                      {h.t ? `-${h.t}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : (
        <p className="card p-4 text-sm text-stone-500">No weekly scores for this league yet. Sleeper fills them in when you sync; for others, 📷 Update adds a week from a screenshot of your matchup.</p>
      )}

      {l.platform === "sleeper" ? (
        <section className="card space-y-3 p-4" aria-label="Players and trades">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <H2>Players & trades</H2>
              {saved && (
                <p className="text-xs text-stone-500">
                  From Sleeper {whenLabel(saved.made_at)}
                  {saved.through_week ? `, through week ${saved.through_week}` : ""}
                </p>
              )}
            </div>
            {table && (
              <button type="button" className={saved ? "btn-ghost text-sm" : "btn-primary"} disabled={busy} onClick={() => void fetchSleeper()}>
                {busy ? "Reading Sleeper…" : saved ? "Refresh" : "Get players & trades from Sleeper"}
              </button>
            )}
          </div>
          {!table && (
            <p className="text-sm text-stone-500">
              One step first: run <code>supabase/migrations/20270211000000_fantasy_wrapups.sql</code> in Supabase.
            </p>
          )}
          <Err msg={err} />
          {saved && <SleeperPart s={saved.data} />}
          {table && !saved && !busy && <p className="text-sm text-stone-500">Your top scorers, the pickups that paid off, how your trades worked out and the points left on your bench.</p>}
        </section>
      ) : (
        <p className="text-sm text-stone-500">Top scorers, pickups and trades come from Sleeper leagues.</p>
      )}
    </div>
  );
}

function Hi({ label, g, margin }: { label: string; g: Game; margin?: boolean }) {
  return (
    <li className="flex justify-between gap-2 py-2">
      <span>{label}</span>
      <span className="text-right">
        <span className="tnum font-medium">
          {f1(g.me)}
          {g.opp != null ? `–${f1(g.opp)}` : ""}
        </span>
        {margin && g.opp != null && <span className="text-stone-500"> (by {f1(Math.abs(g.me - g.opp))})</span>}
        <span className="block text-xs text-stone-500">
          Week {g.week}
          {g.opp_name ? ` vs ${g.opp_name}` : ""}
        </span>
      </span>
    </li>
  );
}

/** One bar per week, your score; W/L under each so the result isn't color alone. */
function WeekBars({ games }: { games: Game[] }) {
  const max = Math.max(...games.map((g) => Math.max(g.me, g.opp ?? 0)), 1);
  return (
    <section className="card p-4" aria-label="Weekly scores">
      <H2>Week by week</H2>
      <div className="mt-3 flex h-32 items-end gap-1" role="img" aria-label={games.map((g) => `Week ${g.week}: ${f1(g.me)}${g.opp != null ? ` to ${f1(g.opp)}, ${g.res}` : ""}`).join("; ")}>
        {games.map((g) => (
          <div key={g.week} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={`Week ${g.week}: ${f1(g.me)}${g.opp != null ? `–${f1(g.opp)}` : ""}${g.opp_name ? ` vs ${g.opp_name}` : ""}`}>
            <div
              className={`w-full max-w-6 rounded-t ${g.res === "W" ? "bg-emerald-500" : g.res === "L" ? "bg-red-400" : "bg-stone-400"}`}
              style={{ height: `${Math.max(4, (g.me / max) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1 text-center text-[10px] text-stone-500" aria-hidden>
        {games.map((g) => (
          <span key={g.week} className="min-w-0 flex-1">
            {g.res === "?" ? "" : g.res}
          </span>
        ))}
      </div>
      <p className="mt-1 flex justify-between text-xs text-stone-500" aria-hidden>
        <span>Week {games[0].week}</span>
        <span>Week {games[games.length - 1].week}</span>
      </p>
    </section>
  );
}

function SleeperPart({ s }: { s: SleeperWrap }) {
  const pos = (p: string | null) => (p ? <span className="text-stone-500"> · {p}</span> : null);
  return (
    <div className="space-y-4 text-sm">
      {s.top.length > 0 && (
        <div>
          <p className="font-medium">Top scorers (while starting for you)</p>
          <ol className="mt-1 divide-y divide-stone-100 dark:divide-stone-800" aria-label="Top scorers">
            {s.top.map((p, i) => (
              <li key={p.id} className="flex justify-between gap-2 py-1.5">
                <span className="min-w-0 truncate">
                  {i + 1}. {p.name}
                  {pos(p.pos)}
                  <span className="text-stone-500">
                    {" "}
                    · {p.starts} start{p.starts === 1 ? "" : "s"}
                  </span>
                </span>
                <span className="tnum shrink-0 font-medium">{f1(p.pts)}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {s.pickups.length > 0 && (
        <div>
          <p className="font-medium">Pickups that paid off</p>
          <ul className="mt-1 divide-y divide-stone-100 dark:divide-stone-800" aria-label="Pickups">
            {s.pickups.map((p) => (
              <li key={p.id} className="flex justify-between gap-2 py-1.5">
                <span className="min-w-0 truncate">
                  {p.name}
                  {pos(p.pos)}
                  <span className="text-stone-500">
                    {" "}
                    · {p.how}, week {p.week}
                  </span>
                </span>
                <span className="tnum shrink-0">{f1(p.pts)} pts</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {s.trades.length > 0 && (
        <div>
          <p className="font-medium">Trades</p>
          <ul className="mt-1 space-y-2" aria-label="Trades">
            {s.trades.map((t, i) => (
              <li key={i} className="rounded-xl bg-stone-50 p-3 dark:bg-stone-900">
                <p className="flex justify-between gap-2">
                  <span className="text-stone-500">
                    Week {t.week}
                    {t.partner ? ` with ${t.partner}` : ""}
                  </span>
                  <span className={`font-medium ${tone(t.net)}`}>{t.net > 0 ? "You won it" : t.net < 0 ? "They won it" : "Even"}</span>
                </p>
                <p>
                  Got: {t.got.map((x) => `${x.name} (${f1(x.pts)})`).join(", ") || "nothing"}
                </p>
                <p>
                  Gave: {t.gave.map((x) => `${x.name} (${f1(x.pts)})`).join(", ") || "nothing"}
                </p>
                <p className="text-xs text-stone-500">
                  Points after the trade, while starting: {t.net > 0 ? "+" : t.net < 0 ? "−" : ""}
                  {f1(Math.abs(t.net))} for you.
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p>
        <span className="font-medium">{f1(s.bench)} points</span> left on your bench
        {s.benchBest && s.benchBest.pts > 0 ? `, the most in week ${s.benchBest.week} (${f1(s.benchBest.pts)})` : ""}.
      </p>
    </div>
  );
}
