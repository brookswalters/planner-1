"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useData } from "@/components/DataProvider";
import { BUILTINS, STARTERS, type Build, type DailyGame, type DailyResult, type Parsed, type Session, type VideoGame } from "@/lib/play";
import { supabaseBrowser } from "@/lib/supabase/client";
import { addDays } from "@/lib/time";

/** Daily games and their results (last 4 months): the Today card and the Play page. */
export function useDailyGames() {
  const [supabase] = useState(supabaseBrowser);
  const { userId, today } = useData();
  const [loaded, setLoaded] = useState(false);
  const [games, setGames] = useState<DailyGame[]>([]);
  const [results, setResults] = useState<DailyResult[]>([]);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!userId) return;
    const n = ++seq.current;
    const [gR, rR] = await Promise.all([
      supabase.from("daily_games").select("*").order("sort").order("created_at"),
      supabase
        .from("daily_results")
        .select("id, game_id, played_on, raw_share, score, solved, details")
        .gte("played_on", addDays(today, -120)),
    ]);
    if (n !== seq.current) return;
    setGames((gR.data ?? []) as DailyGame[]);
    setResults(((rR.data ?? []) as DailyResult[]).map((r) => ({ ...r, score: r.score === null ? null : Number(r.score) })));
    setLoaded(true);
  }, [supabase, userId, today]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    // Coming back from a game's site in another tab: pick up results pasted elsewhere.
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => {
      clearTimeout(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  const setUp = useCallback(
    async (keys: string[]) => {
      const rows = STARTERS.filter((s) => keys.includes(s.key)).map((s, i) => ({
        name: s.name,
        url: s.url,
        category: s.category,
        share_pattern: s.key,
        lower_better: BUILTINS[s.key].lower_better,
        sort: i,
      }));
      const { error } = rows.length ? await supabase.from("daily_games").insert(rows) : { error: null };
      await load();
      return error?.message ?? null;
    },
    [supabase, load],
  );

  const saveResult = useCallback(
    async (gameId: string, parsed: Parsed, raw: string | null, day: string) => {
      const { error } = await supabase
        .from("daily_results")
        .upsert(
          {
            game_id: gameId,
            played_on: day,
            raw_share: raw?.slice(0, 4000) ?? null,
            score: parsed.score,
            solved: parsed.solved,
            details: parsed.details,
          },
          { onConflict: "game_id,played_on" },
        );
      await load();
      return error?.message ?? null;
    },
    [supabase, load],
  );

  const deleteResult = useCallback(
    async (id: string) => {
      await supabase.from("daily_results").delete().eq("id", id);
      await load();
    },
    [supabase, load],
  );

  const saveGame = useCallback(
    async (g: Partial<DailyGame>) => {
      const { id, ...row } = g;
      const { error } = id
        ? await supabase.from("daily_games").update(row).eq("id", id)
        : await supabase.from("daily_games").insert({ ...row, sort: games.length });
      await load();
      return error?.message ?? null;
    },
    [supabase, games.length, load],
  );

  const deleteGame = useCallback(
    async (id: string) => {
      await supabase.from("daily_games").delete().eq("id", id);
      await load();
    },
    [supabase, load],
  );

  return {
    loaded,
    today,
    games,
    active: games.filter((g) => g.active),
    results,
    setUp,
    saveResult,
    deleteResult,
    saveGame,
    deleteGame,
    reload: load,
  };
}
export type DailyApi = ReturnType<typeof useDailyGames>;

type Memory = {
  happened_on: string;
  kind: string;
  title: string;
  people: string[];
  notes: string | null;
  details: Record<string, unknown>;
};

/** Video games, their sessions, the Minecraft Realm builds, and the names of my people. */
export function useVideoGames() {
  const [supabase] = useState(supabaseBrowser);
  const { userId, today } = useData();
  const [loaded, setLoaded] = useState(false);
  const [games, setGames] = useState<VideoGame[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [builds, setBuilds] = useState<Build[]>([]);
  const [people, setPeople] = useState<string[]>([]);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!userId) return;
    const n = ++seq.current;
    const [gR, sR, bR, pR] = await Promise.all([
      supabase.from("video_games").select("*").order("sort").order("created_at"),
      supabase
        .from("game_sessions")
        .select("id, game_id, played_on, minutes, with_people, note, memory_id")
        .order("played_on", { ascending: false }),
      supabase.from("realm_builds").select("*").order("sort").order("created_at"),
      supabase.from("people").select("name, nickname, pinned").order("pinned", { ascending: false }).order("name"),
    ]);
    if (n !== seq.current) return;
    setGames(((gR.data ?? []) as VideoGame[]).map((g) => ({ ...g, hours: Number(g.hours) })));
    setSessions((sR.data ?? []) as Session[]);
    setBuilds((bR.data ?? []) as Build[]);
    setPeople(((pR.data ?? []) as { name: string; nickname: string | null }[]).map((p) => p.nickname || p.name));
    setLoaded(true);
  }, [supabase, userId]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const remember = useCallback(
    async (m: Memory) => {
      const { data } = await supabase.from("memories").insert(m).select("id").single();
      return (data?.id as string | undefined) ?? null;
    },
    [supabase],
  );

  const saveGame = useCallback(
    async (g: Partial<VideoGame>) => {
      const { id, ...row } = g;
      const { error } = id
        ? await supabase.from("video_games").update(row).eq("id", id)
        : await supabase.from("video_games").insert({ ...row, sort: games.length });
      await load();
      return error?.message ?? null;
    },
    [supabase, games.length, load],
  );

  const setStatus = useCallback(
    async (g: VideoGame, status: VideoGame["status"]) => {
      const patch: Partial<VideoGame> = { status };
      if (status === "playing" && !g.started_on) patch.started_on = today;
      if ((status === "finished" || status === "dropped") && !g.finished_on) patch.finished_on = today;
      if (status === "backlog" || status === "playing") patch.finished_on = null;
      setGames((list) => list.map((x) => (x.id === g.id ? { ...x, ...patch } : x)));
      await supabase.from("video_games").update(patch).eq("id", g.id);
      await load();
    },
    [supabase, today, load],
  );

  const deleteGame = useCallback(
    async (id: string) => {
      await supabase.from("video_games").delete().eq("id", id);
      await load();
    },
    [supabase, load],
  );

  /** Log time played. With people, it can also be saved as a memory. */
  const logSession = useCallback(
    async (s: { game: VideoGame; played_on: string; minutes: number; with_people: string[]; note: string; memory: boolean }) => {
      let memory_id: string | null = null;
      if (s.memory) {
        const who = s.with_people.length ? ` with ${s.with_people.join(" & ")}` : "";
        memory_id = await remember({
          happened_on: s.played_on,
          kind: "other",
          title: `Played ${s.game.title}${who}`,
          people: s.with_people,
          notes: s.note.trim() || null,
          details: { source: "play", game: s.game.title, minutes: s.minutes },
        });
      }
      const { error } = await supabase
        .from("game_sessions")
        .insert({
          game_id: s.game.id,
          played_on: s.played_on,
          minutes: s.minutes,
          with_people: s.with_people,
          note: s.note.trim() || null,
          memory_id,
        });
      if (!error && s.game.status === "backlog")
        await supabase
          .from("video_games")
          .update({ status: "playing", started_on: s.game.started_on ?? s.played_on })
          .eq("id", s.game.id);
      await load();
      return error?.message ?? null;
    },
    [supabase, remember, load],
  );

  const deleteSession = useCallback(
    async (id: string) => {
      await supabase.from("game_sessions").delete().eq("id", id);
      await load();
    },
    [supabase, load],
  );

  const saveBuild = useCallback(
    async (b: Partial<Build>) => {
      const { id, ...row } = b;
      const { error } = id
        ? await supabase.from("realm_builds").update(row).eq("id", id)
        : await supabase.from("realm_builds").insert({ ...row, sort: builds.length });
      await load();
      return error?.message ?? null;
    },
    [supabase, builds.length, load],
  );

  /** Make a build the current one (the old current one goes back to next up). */
  const makeCurrent = useCallback(
    async (b: Build) => {
      await supabase.from("realm_builds").update({ status: "next" }).eq("status", "current");
      await supabase.from("realm_builds").update({ status: "current" }).eq("id", b.id);
      await load();
    },
    [supabase, load],
  );

  /** A finished build becomes a memory. */
  const finishBuild = useCallback(
    async (b: Build) => {
      const memory_id =
        b.memory_id ??
        (await remember({
          happened_on: today,
          kind: "milestone",
          title: `Minecraft: finished ${b.name}`,
          people: b.with_people,
          notes: b.notes,
          details: { source: "play", realm_build: b.name },
        }));
      await supabase.from("realm_builds").update({ status: "done", done_on: today, memory_id }).eq("id", b.id);
      await load();
    },
    [supabase, remember, today, load],
  );

  const deleteBuild = useCallback(
    async (id: string) => {
      await supabase.from("realm_builds").delete().eq("id", id);
      await load();
    },
    [supabase, load],
  );

  return {
    loaded,
    today,
    games,
    sessions,
    builds,
    people,
    saveGame,
    setStatus,
    deleteGame,
    logSession,
    deleteSession,
    saveBuild,
    makeCurrent,
    finishBuild,
    deleteBuild,
  };
}
export type VideoApi = ReturnType<typeof useVideoGames>;
