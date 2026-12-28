"use client";
// Fantasy leagues: Sleeper syncs on its own; ESPN, Yahoo and others by screenshot or by hand.
import Link from "next/link";
import { useState } from "react";
import { Sheet } from "@/components/Sheet";
import { finishedPlace, payoutLine, placesTotal, PLATFORMS, record, STAGES, stageLabel, type FantasyShot, type League, type Platform, type Stage } from "@/lib/sports";
import { draftsOf, MoneyHolding, ordinal, savePayouts, WhereImAt, type PayoutDraft } from "./Payouts";
import { Err, H2, ShotButton, fromLocalInput, intOrNull, moneyOrNull, toLocalInput, usd, whenLabel } from "./parts";
import type { SportsApi } from "./useSports";

type WeekIn = { week: number; my_score: number; opp_name: string | null; opp_score: number | null };
/** A league being added or edited; _week is a matchup read from a screenshot, saved with it. */
type Draft = Partial<League> & { _week?: WeekIn };

const platformLabel = (p: Platform) => PLATFORMS.find((x) => x.id === p)?.label ?? "Other";

export function FantasyTab({ api }: { api: SportsApi }) {
  const year = Number(api.today.slice(0, 4));
  const [editing, setEditing] = useState<Draft | null>(null);
  const [showOld, setShowOld] = useState(false);
  // A fantasy season runs Sep–Jan: early in the year, last year's leagues are still "this season".
  const current = api.leagues.filter((l) => !l.archived && l.season >= year - 1);
  const old = api.leagues.filter((l) => !current.includes(l));
  const fromShot = (out: { fantasy: FantasyShot }, base?: League) => {
    const f = out.fantasy;
    setEditing({
      ...(base ?? { platform: "espn", season: api.today.slice(5, 7) < "08" ? year - 1 : year }),
      ...(f.league && !base ? { name: f.league } : {}),
      ...(f.team ? { team_name: f.team } : {}),
      ...(f.wins != null ? { wins: f.wins } : {}),
      ...(f.losses != null ? { losses: f.losses } : {}),
      ...(f.ties != null ? { ties: f.ties } : {}),
      ...(f.rank != null ? { rank: f.rank } : {}),
      ...(f.teams != null ? { teams: f.teams } : {}),
      ...(f.points_for != null ? { points_for: f.points_for } : {}),
      ...(f.points_against != null ? { points_against: f.points_against } : {}),
      ...(f.week != null ? { week: f.week } : {}),
      _week: f.week != null && f.my_score != null ? { week: f.week, my_score: f.my_score, opp_name: f.opp_name, opp_score: f.opp_score } : undefined,
    });
  };

  return (
    <div className="space-y-4">
      {api.payoutsReady && (
        <>
          <WhereImAt api={api} leagues={current} />
          <MoneyHolding key={String(api.settings?.league_cash ?? "")} api={api} leagues={current} />
        </>
      )}
      <SleeperCard api={api} />

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <H2>Your leagues</H2>
          <div className="flex flex-wrap gap-2">
            <ShotButton<{ fantasy: FantasyShot }> mode="fantasy" label="📷 From a screenshot" onRead={(o) => fromShot(o)} />
            <button type="button" className="btn-outline" onClick={() => setEditing({ platform: "espn", season: api.today.slice(5, 7) < "08" ? year - 1 : year })}>
              + Add a league
            </button>
          </div>
        </div>
        {!current.length && (
          <p className="card p-4 text-sm text-stone-500">
            Connect Sleeper above, or add an ESPN or Yahoo league: a screenshot of the standings or your matchup fills it in.
          </p>
        )}
        {current.map((l) => (
          <LeagueCard key={l.id} api={api} l={l} onEdit={() => setEditing(l)} onShot={(o) => fromShot(o, l)} />
        ))}
        {old.length > 0 && (
          <button type="button" className="btn-ghost text-sm" onClick={() => setShowOld(!showOld)}>
            {showOld ? "Hide" : "Show"} past seasons ({old.length})
          </button>
        )}
        {showOld && old.map((l) => <LeagueCard key={l.id} api={api} l={l} onEdit={() => setEditing(l)} />)}
      </section>

      {editing && <LeagueSheet api={api} initial={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function SleeperCard({ api }: { api: SportsApi }) {
  const s = api.settings;
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const call = async (body: object) => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch("/api/sports/sleeper", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? "Couldn't sync Sleeper.");
      if ("leagues" in j) setMsg(j.leagues ? `Synced ${j.leagues} league${j.leagues === 1 ? "" : "s"}${j.week ? ` through week ${j.week}` : ""}.` : `No ${j.season} leagues on Sleeper yet.`);
      await api.reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't sync Sleeper.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card space-y-2 p-4" aria-label="Sleeper">
      {s?.sleeper_username ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p>
              <span className="font-medium">Sleeper</span> <span className="text-stone-500">@{s.sleeper_username}</span>
              {s.synced_at && <span className="block text-sm text-stone-500">Synced {whenLabel(s.synced_at)}</span>}
            </p>
            <div className="flex gap-2">
              <button type="button" className="btn-primary" disabled={busy} onClick={() => void call({})}>
                {busy ? "Syncing…" : "Sync now"}
              </button>
              <button type="button" className="btn-ghost" disabled={busy} onClick={() => void call({ disconnect: true })}>
                Disconnect
              </button>
            </div>
          </div>
        </>
      ) : (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) void call({ username: name.trim() });
          }}
        >
          <label className="min-w-48 flex-1 text-sm">
            <span className="mb-1 block font-medium">Sleeper username</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoCapitalize="none" autoCorrect="off" placeholder="your Sleeper username" />
          </label>
          <button className="btn-primary" disabled={busy || !name.trim()}>
            {busy ? "Connecting…" : "Connect Sleeper"}
          </button>
          <p className="basis-full text-xs text-stone-500">Sleeper&apos;s public data: no password. Pulls this season&apos;s leagues, your record, standings and weekly scores.</p>
        </form>
      )}
      {msg && (
        <p className="text-sm text-stone-600 dark:text-stone-400" role="status">
          {msg}
        </p>
      )}
      <Err msg={err} />
    </section>
  );
}

function LeagueCard({ api, l, onEdit, onShot }: { api: SportsApi; l: League; onEdit: () => void; onShot?: (o: { fantasy: FantasyShot }) => void }) {
  const weeks = api.weeks.filter((w) => w.league_id === l.id && w.my_score != null).sort((a, b) => b.week - a.week);
  const last = weeks[0];
  const draftAhead = l.draft_at && l.draft_at > new Date().toISOString();
  const recent = weeks.slice(0, 6).reverse();
  const pays = payoutLine(api.payouts.filter((p) => p.league_id === l.id));
  const stage = stageLabel(l.stage);
  return (
    <article id={`league-${l.id}`} className="card scroll-mt-20 space-y-2 p-4" aria-label={l.name}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-semibold">{l.name}</h3>
          <p className="text-sm text-stone-500">
            {platformLabel(l.platform)} · {l.season}
            {l.team_name ? ` · ${l.team_name}` : ""}
          </p>
        </div>
        <div className="text-right">
          <p className="tnum text-xl font-semibold">{record(l)}</p>
          {l.rank && (
            <p className="text-sm text-stone-500">
              {l.rank}
              {ord(l.rank)}
              {l.teams ? ` of ${l.teams}` : ""}
            </p>
          )}
        </div>
      </div>
      {(l.points_for != null || last) && (
        <p className="text-sm text-stone-600 dark:text-stone-400">
          {l.points_for != null && (
            <>
              {l.points_for.toFixed(1)} points for{l.points_against != null ? `, ${l.points_against.toFixed(1)} against` : ""}
            </>
          )}
          {l.points_for != null && last ? " · " : ""}
          {last && (
            <>
              Week {last.week}: {last.my_score?.toFixed(1)}
              {last.opp_score != null ? `–${last.opp_score.toFixed(1)}` : ""}
              {last.opp_name ? ` vs ${last.opp_name}` : ""}
            </>
          )}
        </p>
      )}
      {recent.length > 1 && (
        <p className="flex gap-1" aria-label="Recent weeks">
          {recent.map((w) => {
            const res = w.opp_score == null ? "?" : (w.my_score ?? 0) > w.opp_score ? "W" : (w.my_score ?? 0) < w.opp_score ? "L" : "T";
            return (
              <span
                key={w.week}
                title={`Week ${w.week}`}
                className={`grid size-7 place-items-center rounded-md text-xs font-semibold ${res === "W" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : res === "L" ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300" : "bg-stone-100 text-stone-600 dark:bg-stone-800"}`}
              >
                {res}
              </span>
            );
          })}
        </p>
      )}
      {draftAhead && <p className="text-sm font-medium">📋 Draft {whenLabel(l.draft_at!)}</p>}
      {(stage || pays) && (
        <p className="text-sm">
          {stage && <span className="font-medium">{stage}</span>}
          {stage && pays ? " · " : ""}
          {pays && <span className="text-stone-500">{pays}</span>}
          {l.holds_money && <span className="text-stone-500"> · you hold the money</span>}
        </p>
      )}
      {(l.entry_fee != null || l.winnings != null) && (
        <p className="text-sm text-stone-500">
          {l.entry_fee != null ? `Buy-in ${usd(l.entry_fee)}` : ""}
          {l.entry_fee != null && l.winnings ? " · " : ""}
          {l.winnings ? `Won ${usd(l.winnings)}` : ""}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-ghost text-sm" onClick={onEdit} aria-label={`Edit ${l.name}`}>
          Edit
        </button>
        {weeks.length > 0 && (
          <Link href={`/sports/wrap?league=${l.id}`} className="btn-ghost text-sm">
            🏆 Season wrap-up
          </Link>
        )}
        {onShot && l.platform !== "sleeper" && <ShotButton<{ fantasy: FantasyShot }> mode="fantasy" label="📷 Update" className="btn-ghost text-sm" onRead={onShot} />}
      </div>
    </article>
  );
}

const ord = (n: number) => (n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th"));

function LeagueSheet({ api, initial, onClose }: { api: SportsApi; initial: Draft; onClose: () => void }) {
  const [f, setF] = useState({
    name: initial.name ?? "",
    platform: (initial.platform ?? "espn") as Platform,
    season: String(initial.season ?? api.today.slice(0, 4)),
    team_name: initial.team_name ?? "",
    wins: String(initial.wins ?? 0),
    losses: String(initial.losses ?? 0),
    ties: String(initial.ties ?? 0),
    rank: initial.rank != null ? String(initial.rank) : "",
    teams: initial.teams != null ? String(initial.teams) : "",
    points_for: initial.points_for != null ? String(initial.points_for) : "",
    points_against: initial.points_against != null ? String(initial.points_against) : "",
    draft_at: toLocalInput(initial.draft_at ?? null),
    entry_fee: initial.entry_fee != null ? String(initial.entry_fee) : "",
    winnings: initial.winnings != null ? String(initial.winnings) : "",
    note: initial.note ?? "",
  });
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const synced = initial.platform === "sleeper" && !!initial.ext_id;
  const before = initial.id ? api.payouts.filter((p) => p.league_id === initial.id) : [];
  const [stage, setStage] = useState<Stage | "">(initial.stage ?? "");
  const [holds, setHolds] = useState(!!initial.holds_money);
  const [pays, setPays] = useState<PayoutDraft[]>(() => draftsOf(before));
  // Finishing in a paid place: offer (never force) to fill in Won from that payout.
  const [offer, setOffer] = useState<number | null>(null);
  const setPay = (i: number, patch: Partial<PayoutDraft>) => setPays(pays.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const pickStage = (s: Stage | "") => {
    setStage(s);
    const place = finishedPlace(s || null);
    const amt = place ? moneyOrNull(pays.find((p) => p.place === place)?.amount ?? "") : null;
    setOffer(amt && amt > 0 && amt !== moneyOrNull(f.winnings) ? amt : null);
  };
  const placeTotal = placesTotal(pays.filter((p) => p.place != null).map((p) => ({ id: "", league_id: "", place: p.place, label: null, amount: moneyOrNull(p.amount) ?? 0, paid_to: null, is_me: false, paid_on: null })));
  const pot = moneyOrNull(f.entry_fee) != null && intOrNull(f.teams) ? moneyOrNull(f.entry_fee)! * intOrNull(f.teams)! : null;
  const save = async () => {
    if (!f.name.trim()) return setErr("Give it a name.");
    const row = {
      name: f.name.trim().slice(0, 100),
      platform: f.platform,
      season: intOrNull(f.season) ?? Number(api.today.slice(0, 4)),
      team_name: f.team_name.trim() || null,
      wins: intOrNull(f.wins) ?? 0,
      losses: intOrNull(f.losses) ?? 0,
      ties: intOrNull(f.ties) ?? 0,
      rank: intOrNull(f.rank),
      teams: intOrNull(f.teams),
      points_for: moneyOrNull(f.points_for),
      points_against: moneyOrNull(f.points_against),
      draft_at: fromLocalInput(f.draft_at),
      entry_fee: moneyOrNull(f.entry_fee),
      winnings: moneyOrNull(f.winnings),
      note: f.note.trim() || null,
      week: initial._week?.week ?? initial.week ?? null,
      updated_at: new Date().toISOString(),
      ...(api.payoutsReady ? { stage: stage || null, holds_money: holds } : {}),
    };
    let id = initial.id;
    if (id) {
      const e = await api.run((sb) => sb.from("fantasy_leagues").update(row).eq("id", id!));
      if (e) return setErr(e);
    } else {
      const { data, error } = await api.supabase.from("fantasy_leagues").insert({ ...row, user_id: api.userId }).select("id").single();
      if (error) return setErr(error.message);
      id = data.id;
    }
    if (api.payoutsReady && id) {
      const e = await savePayouts(api, id, before, pays);
      if (e) {
        await api.reload();
        return setErr(e);
      }
    }
    if (initial._week && id) {
      await api.supabase.from("fantasy_weeks").upsert({ user_id: api.userId, league_id: id, ...initial._week }, { onConflict: "league_id,week" });
    }
    await api.reload();
    onClose();
  };
  const remove = async () => {
    if (!initial.id || !confirm(`Delete ${initial.name}?`)) return;
    const e = await api.run((sb) => sb.from("fantasy_leagues").delete().eq("id", initial.id!));
    if (e) return setErr(e);
    onClose();
  };
  const archive = async () => {
    if (!initial.id) return;
    const e = await api.run((sb) => sb.from("fantasy_leagues").update({ archived: !initial.archived }).eq("id", initial.id!));
    if (e) return setErr(e);
    onClose();
  };
  const L = ({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) => (
    <label className={`text-sm ${wide ? "col-span-2" : ""}`}>
      <span className="mb-1 block font-medium">{label}</span>
      {children}
    </label>
  );
  return (
    <Sheet open onClose={onClose} title={initial.id ? "Edit league" : "Add a league"}>
      <div className="space-y-3">
        {initial._week && (
          <p className="rounded-lg bg-stone-50 p-2 text-sm dark:bg-stone-900">
            From your screenshot. Week {initial._week.week}: {initial._week.my_score}
            {initial._week.opp_score != null ? `–${initial._week.opp_score}` : ""}
            {initial._week.opp_name ? ` vs ${initial._week.opp_name}` : ""} is saved too. Check it, then Save.
          </p>
        )}
        {synced && <p className="text-sm text-stone-500">Record, rank and points come from Sleeper on each sync. Buy-in, winnings, notes, where you&apos;re at and payouts are yours to set.</p>}
        <div className="grid grid-cols-2 gap-3">
          {L({ label: "League", wide: true, children: <input className="input" value={f.name} onChange={set("name")} disabled={synced} /> })}
          {L({
            label: "Where",
            children: (
              <select className="input" value={f.platform} onChange={set("platform")} disabled={synced}>
                {PLATFORMS.filter((p) => p.id !== "sleeper" || synced).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            ),
          })}
          {L({ label: "Season", children: <input className="input" inputMode="numeric" value={f.season} onChange={set("season")} disabled={synced} /> })}
          {L({ label: "Your team", wide: true, children: <input className="input" value={f.team_name} onChange={set("team_name")} disabled={synced} /> })}
          {!synced && (
            <>
              {L({ label: "Wins", children: <input className="input" inputMode="numeric" value={f.wins} onChange={set("wins")} /> })}
              {L({ label: "Losses", children: <input className="input" inputMode="numeric" value={f.losses} onChange={set("losses")} /> })}
              {L({ label: "Ties", children: <input className="input" inputMode="numeric" value={f.ties} onChange={set("ties")} /> })}
              {L({ label: "Place", children: <input className="input" inputMode="numeric" value={f.rank} onChange={set("rank")} placeholder="3" /> })}
              {L({ label: "Teams", children: <input className="input" inputMode="numeric" value={f.teams} onChange={set("teams")} placeholder="12" /> })}
              {L({ label: "Points for", children: <input className="input" inputMode="decimal" value={f.points_for} onChange={set("points_for")} /> })}
              {L({ label: "Points against", children: <input className="input" inputMode="decimal" value={f.points_against} onChange={set("points_against")} /> })}
              {L({ label: "Draft", wide: true, children: <input className="input" type="datetime-local" value={f.draft_at} onChange={set("draft_at")} aria-label="Draft time" /> })}
            </>
          )}
          {L({ label: "Buy-in", children: <input className="input" inputMode="decimal" value={f.entry_fee} onChange={set("entry_fee")} placeholder="$" /> })}
          {L({ label: "Won", children: <input className="input" inputMode="decimal" value={f.winnings} onChange={set("winnings")} placeholder="$" /> })}
          {L({ label: "Note", wide: true, children: <input className="input" value={f.note} onChange={set("note")} /> })}
        </div>
        {api.payoutsReady && (
          <fieldset className="space-y-3 rounded-xl border border-stone-200 p-3 dark:border-stone-800" aria-label="Payouts">
            <legend className="px-1 text-sm font-medium">Where you&apos;re at and payouts</legend>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Where you&apos;re at</span>
              <select className="input" value={stage} onChange={(e) => pickStage(e.target.value as Stage | "")} aria-label="Stage">
                <option value="">Not set</option>
                {STAGES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            {offer != null && (
              <p className="flex flex-wrap items-center gap-2 rounded-lg bg-stone-50 p-2 text-sm dark:bg-stone-900" role="status">
                Fill in Won with {usd(offer)}?
                <button
                  type="button"
                  className="btn-outline text-sm"
                  onClick={() => {
                    setF({ ...f, winnings: String(offer) });
                    setOffer(null);
                  }}
                >
                  Fill in
                </button>
                <button type="button" className="btn-ghost text-sm" onClick={() => setOffer(null)}>
                  No thanks
                </button>
              </p>
            )}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={holds} onChange={(e) => setHolds(e.target.checked)} />I hold the money for this league
            </label>
            <ul className="space-y-2" aria-label="Payout rows">
              {pays.map((p, i) => (
                <li key={p.id ?? `new-${i}`} className="flex flex-wrap items-center gap-2">
                  {p.place != null ? (
                    <span className="w-12 shrink-0 text-sm font-medium">{ordinal(p.place)}</span>
                  ) : (
                    <input className="input min-w-32 flex-1" value={p.label} onChange={(e) => setPay(i, { label: e.target.value })} placeholder="What for" aria-label="Extra payment for" maxLength={100} />
                  )}
                  <input
                    className="input w-24!"
                    inputMode="decimal"
                    value={p.amount}
                    onChange={(e) => setPay(i, { amount: e.target.value })}
                    placeholder="$"
                    aria-label={p.place != null ? `${ordinal(p.place)} place pays` : "Extra payment amount"}
                  />
                  {holds && (
                    <input
                      className="input min-w-28 flex-1"
                      value={p.paid_to}
                      onChange={(e) => setPay(i, { paid_to: e.target.value })}
                      placeholder="Goes to"
                      aria-label={p.place != null ? `${ordinal(p.place)} place goes to` : "Extra payment goes to"}
                      maxLength={100}
                    />
                  )}
                  {holds && (
                    <label className="flex items-center gap-1 text-xs text-stone-500">
                      <input type="checkbox" checked={p.is_me} onChange={(e) => setPay(i, { is_me: e.target.checked })} />
                      Me
                    </label>
                  )}
                  {p.paid_on && <span className="text-xs text-emerald-700 dark:text-emerald-400">Paid</span>}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-ghost text-sm"
                onClick={() => setPays([...pays.filter((p) => p.place != null), { place: Math.max(0, ...pays.map((p) => p.place ?? 0)) + 1, label: "", amount: "", paid_to: "", is_me: false, paid_on: null }, ...pays.filter((p) => p.place == null)])}
              >
                + Add a place
              </button>
              <button type="button" className="btn-ghost text-sm" onClick={() => setPays([...pays, { place: null, label: "", amount: "", paid_to: "", is_me: false, paid_on: null }])}>
                + Add an extra payment
              </button>
            </div>
            {pot != null && placeTotal > 0 && Math.abs(pot - placeTotal) >= 0.01 && (
              <p className="text-sm text-amber-700 dark:text-amber-400">
                Buy-in × teams is {usd(pot)}, and the places pay {usd(placeTotal)}. Worth a look, unless the league keeps some back.
              </p>
            )}
            <p className="text-xs text-stone-500">Leave an amount blank to remove it. Tick Me on your own payout once you&apos;ve won it, so it isn&apos;t counted as money to send.</p>
          </fieldset>
        )}
        <Err msg={err} />
        <div className="flex flex-wrap justify-end gap-2">
          {initial.id && (
            <>
              <button type="button" className="btn-ghost mr-auto text-red-700" onClick={() => void remove()}>
                Delete
              </button>
              <button type="button" className="btn-ghost" onClick={() => void archive()}>
                {initial.archived ? "Unarchive" : "Archive"}
              </button>
            </>
          )}
          <button type="button" className="btn-primary" onClick={() => void save()}>
            Save
          </button>
        </div>
      </div>
    </Sheet>
  );
}
