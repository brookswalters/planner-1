import { describe, expect, it, vi } from "vitest";
import { CARD_GAMES, cardGame, golfDb, GolfError, type GolfKind, type GolfStore } from "@/lib/golf-db";

function memStore() {
  const rows = new Map<string, unknown>();
  const watchers = new Set<() => void>();
  const k = (kind: GolfKind, key: string) => `${kind}|${key}`;
  const ping = () => watchers.forEach((w) => w());
  const store: GolfStore & { rows: Map<string, unknown>; fail?: string } = {
    rows,
    async list(kind) {
      if (store.fail) throw new Error(store.fail);
      return [...rows].filter(([x]) => x.startsWith(kind + "|")).map(([x, data]) => ({ key: x.split("|")[1], data }));
    },
    async get(kind, key) {
      if (store.fail) throw new Error(store.fail);
      return rows.has(k(kind, key)) ? { key, data: rows.get(k(kind, key)) } : null;
    },
    async put(kind, key, data) {
      if (store.fail) throw new Error(store.fail);
      rows.set(k(kind, key), data);
      ping();
    },
    async del(kind, key) {
      rows.delete(k(kind, key));
      ping();
    },
    watch(fn) {
      watchers.add(fn);
      return () => watchers.delete(fn);
    },
  };
  return store;
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("golf db", () => {
  it("saves, reads and deletes games, config and the live match", async () => {
    const s = memStore();
    const db = golfDb(s);
    await db.collection("games").doc("g1").set({ holes: [{ a: 3, b: 5 }], status: "final" });
    await db.doc("config/main").set({ a: "Ann", b: "Bo" });
    await db.doc("live/match").set({ id: "m1", seq: 1 });
    expect(s.rows.get("game|g1")).toEqual({ holes: [{ a: 3, b: 5 }], status: "final" });
    expect(s.rows.get("config|main")).toEqual({ a: "Ann", b: "Bo" });

    const all = await db.collection("games").get();
    expect(all.docs.map((d) => [d.id, d.data()])).toEqual([["g1", { holes: [{ a: 3, b: 5 }], status: "final" }]]);
    const live = await db.doc("live/match").get();
    expect(live.exists).toBe(true);
    expect(live.data()).toEqual({ id: "m1", seq: 1 });

    await db.doc("live/match").delete();
    const gone = await db.doc("live/match").get();
    expect(gone.exists).toBe(false);
    expect(gone.data()).toBeUndefined();
  });

  it("hands out copies, so the game can't change what's saved by accident", async () => {
    const s = memStore();
    const db = golfDb(s);
    const body = { holes: [{ a: 1, b: 2 }] };
    await db.collection("games").doc("g").set(body);
    body.holes[0].a = 99;
    const d = (await db.collection("games").get()).docs[0].data() as typeof body;
    d.holes[0].b = 77;
    expect(s.rows.get("game|g")).toEqual({ holes: [{ a: 1, b: 2 }] });
  });

  it("calls snapshot listeners at start and after every change, never from cache", async () => {
    const s = memStore();
    const db = golfDb(s);
    const seen: string[][] = [];
    const cache: boolean[] = [];
    const stop = db.collection("games").onSnapshot((snap) => {
      seen.push(snap.docs.map((d) => d.id));
      cache.push(snap.metadata.fromCache);
    });
    await tick();
    await db.collection("games").doc("a").set({ holes: [] });
    await tick();
    await db.collection("games").doc("b").set({ holes: [] });
    await tick();
    expect(seen[0]).toEqual([]);
    expect(seen.at(-1)).toEqual(["a", "b"]);
    expect(cache.every((c) => c === false)).toBe(true);
    stop();
    const n = seen.length;
    await db.collection("games").doc("c").set({ holes: [] });
    await tick();
    expect(seen.length).toBe(n);
  });

  it("doc listeners see the live match come and go", async () => {
    const s = memStore();
    const db = golfDb(s);
    const states: boolean[] = [];
    const stop = db.doc("live/match").onSnapshot((d) => states.push(d.exists));
    await tick();
    await db.doc("live/match").set({ seq: 1 });
    await tick();
    await db.doc("live/match").delete();
    await tick();
    stop();
    expect(states[0]).toBe(false);
    expect(states).toContain(true);
    expect(states.at(-1)).toBe(false);
  });

  it("gives errors a code the game shows", async () => {
    const s = memStore();
    const db = golfDb(s);
    s.fail = "new row violates row-level security policy";
    await expect(db.collection("games").doc("g").set({ holes: [] })).rejects.toMatchObject({ code: "permission_denied" });
    s.fail = "fetch failed";
    await expect(db.doc("live/match").get()).rejects.toMatchObject({ code: "unavailable" });
    const onErr = vi.fn();
    const stop = db.collection("games").onSnapshot(() => {}, onErr);
    await tick();
    stop();
    expect(onErr).toHaveBeenCalledWith(expect.objectContaining({ code: "unavailable" }));
  });

  it("refuses bad paths, ids and oversized saves", async () => {
    const db = golfDb(memStore());
    expect(() => db.collection("people")).toThrow(GolfError);
    expect(() => db.doc("config")).toThrow(GolfError);
    expect(() => db.doc("config/main/x")).toThrow(GolfError);
    expect(() => db.collection("games").doc("")).toThrow(GolfError);
    expect(() => db.collection("games").doc("x".repeat(61))).toThrow(GolfError);
    await expect(db.doc("config/main").set("nope")).rejects.toMatchObject({ code: "invalid_argument" });
    await expect(db.collection("games").doc("big").set({ s: "x".repeat(200_000) })).rejects.toMatchObject({ code: "invalid_argument" });
  });
});

describe("card games list", () => {
  it("has a game file for each id and finds them by id", () => {
    expect(CARD_GAMES.map((g) => g.id)).toEqual(["swoop", "poker", "golf"]);
    expect(cardGame("golf")?.title).toBe("Golf Card Scores");
    expect(cardGame("../etc")).toBeNull();
  });
});
