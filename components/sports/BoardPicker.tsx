"use client";
// "Pick from the board": choose a sport, a game, then the bet; the pick form fills itself in. Picks page only.
import { useEffect, useMemo, useState } from "react";
import { BOARD_SPORTS, boardFill, boardOptions, gameTitle, searchBoard, type Board, type BoardGame, type BoardOption } from "@/lib/board";
import { bookName } from "@/lib/cbb-link";

export type BoardChoice = ReturnType<typeof boardFill> & { book: string | null };

const am = (n: number | null) => (n == null ? "" : n > 0 ? `+${n}` : `${n}`);
const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-US", { timeZone: "America/Chicago", weekday: "short", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";

export function BoardPicker({ sport: first, book, onPick, onClose }: { sport: string; book: string | null; onPick: (c: BoardChoice) => void; onClose: () => void }) {
  const [sport, setSport] = useState(BOARD_SPORTS.includes(first) ? first : "NFL");
  const [loaded, setLoaded] = useState<{ sport: string; board: Board | null; error: string | null } | null>(null);
  const [q, setQ] = useState("");
  const [game, setGame] = useState<BoardGame | null>(null);
  const [pq, setPq] = useState("");
  const loading = loaded?.sport !== sport;

  useEffect(() => {
    let live = true;
    const qs = new URLSearchParams({ sport, ...(book ? { book } : {}) });
    void fetch(`/api/sports/board?${qs}`)
      .then(async (r) => {
        const body = (await r.json().catch(() => ({}))) as Board & { error?: string };
        if (live) setLoaded({ sport, board: r.ok ? body : null, error: r.ok ? null : (body.error ?? "Couldn't load games right now.") });
      })
      .catch(() => live && setLoaded({ sport, board: null, error: "Couldn't load games right now." }));
    return () => {
      live = false;
    };
  }, [sport, book]);

  const board = loading ? null : loaded?.board;
  const games = useMemo(() => searchBoard(board?.games ?? [], q), [board, q]);
  const fromModel = board?.source === "model";
  const choose = (g: BoardGame, o: BoardOption | null) => onPick({ ...boardFill(g, o), book: fromModel && board?.book ? bookName(board.book) : null });

  const source = board ? (fromModel ? `Lines from your model's feed${board.book ? ` (${bookName(board.book)})` : ""}${board.at ? `, as of ${new Date(board.at).toLocaleTimeString("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" })}` : ""}.` : "Games and lines from ESPN.") : "";

  if (game) {
    const opts = boardOptions(game);
    const main = opts.filter((o) => o.group !== "Props");
    const words = pq.toLowerCase().split(/\s+/).filter(Boolean);
    const props = opts.filter((o) => o.group === "Props" && words.every((w) => o.pick.toLowerCase().includes(w)));
    return (
      <section className="space-y-3" aria-label="Pick a bet">
        <div className="flex items-center justify-between gap-2">
          <button type="button" className="btn-ghost -ml-2 px-2" onClick={() => setGame(null)}>
            ‹ Games
          </button>
          <button type="button" className="btn-ghost px-2 text-sm" onClick={onClose}>
            Type it instead
          </button>
        </div>
        <p className="font-semibold">
          {gameTitle(game)} <span className="text-sm font-normal text-stone-500">· {when(game.start)}</span>
        </p>
        {(["Spread", "Moneyline", "Total"] as const).map((grp) => {
          const xs = main.filter((o) => o.group === grp);
          if (!xs.length) return null;
          return (
            <div key={grp}>
              <h3 className="mb-1 text-xs font-medium tracking-wide text-stone-500 uppercase">{grp}</h3>
              <div className="grid grid-cols-2 gap-2">
                {xs.map((o) => (
                  <button key={o.pick} type="button" aria-label={`${o.pick} ${am(o.odds)}`.trim()} className="btn-outline flex min-h-14 min-w-0 flex-col items-start justify-center px-3 py-1.5 text-left" onClick={() => choose(game, o)}>
                    <span className="block w-full truncate text-sm">{o.pick.slice(0, o.pick.lastIndexOf(" "))}</span>
                    <span className="tnum block font-semibold">
                      {o.pick.slice(o.pick.lastIndexOf(" ") + 1)}
                      {o.odds != null && <span className="ml-1.5 font-normal text-stone-500">{am(o.odds)}</span>}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
        {opts.some((o) => o.group === "Props") && (
          <div>
            <h3 className="mb-1 text-xs font-medium tracking-wide text-stone-500 uppercase">Player props</h3>
            <input className="input mb-2" value={pq} onChange={(e) => setPq(e.target.value)} placeholder="Search a player or stat" aria-label="Search props" />
            <ul className="max-h-72 space-y-1.5 overflow-y-auto">
              {props.slice(0, 60).map((o) => (
                <li key={o.pick}>
                  <button type="button" className="btn-outline min-h-10 w-full justify-between px-3 text-left text-sm" onClick={() => choose(game, o)}>
                    <span className="truncate">{o.pick}</span>
                    <span className="tnum shrink-0 text-stone-500">{am(o.odds)}</span>
                  </button>
                </li>
              ))}
              {props.length > 60 && <li className="text-xs text-stone-500">Search to see more ({props.length - 60} not shown).</li>}
              {!props.length && <li className="text-sm text-stone-500">No props match.</li>}
            </ul>
          </div>
        )}
        {!opts.length && <p className="text-sm text-stone-500">No lines posted for this one yet.</p>}
        <button type="button" className="btn-ghost w-full text-sm" onClick={() => choose(game, null)}>
          Just fill in the game (I&apos;ll type the pick)
        </button>
        <p className="text-xs text-stone-500">{source} Check the odds match what your book shows; you can change them.</p>
      </section>
    );
  }

  return (
    <section className="space-y-3" aria-label="Pick from the board">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">Pick from the board</h3>
        <button type="button" className="btn-ghost px-2 text-sm" onClick={onClose}>
          Type it instead
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <select className="input" value={sport} onChange={(e) => (setSport(e.target.value), setQ(""))} aria-label="Board sport">
          {BOARD_SPORTS.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a team" aria-label="Search games" />
      </div>
      {loading ? (
        <p className="text-sm text-stone-500">Loading games…</p>
      ) : loaded?.error ? (
        <p className="text-sm text-red-700 dark:text-red-400">{loaded.error}</p>
      ) : games.length ? (
        <ul className="max-h-96 space-y-1.5 overflow-y-auto" aria-label="Games">
          {games.slice(0, 100).map((g) => (
            <li key={g.id}>
              <button type="button" className="card flex min-h-12 w-full items-center justify-between gap-2 px-3 py-2 text-left" onClick={() => (setGame(g), setPq(""))}>
                <span className="min-w-0">
                  <span className="block truncate font-medium">{gameTitle(g)}</span>
                  <span className="block text-xs text-stone-500">
                    {when(g.start)}
                    {g.lines?.homeSpread != null ? ` · ${g.home} ${g.lines.homeSpread === 0 ? "pk" : g.lines.homeSpread > 0 ? `+${g.lines.homeSpread}` : g.lines.homeSpread}` : ""}
                    {g.lines?.total != null ? ` · O/U ${g.lines.total}` : ""}
                    {g.props.length ? ` · ${g.props.length} props` : ""}
                  </span>
                </span>
                <span className="text-stone-400" aria-hidden>
                  ›
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-stone-500">{q ? "No games match." : "No upcoming games on the board this week."}</p>
      )}
      {source && <p className="text-xs text-stone-500">{source}</p>}
    </section>
  );
}
